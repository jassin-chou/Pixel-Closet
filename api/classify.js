// POST /api/classify
// Body: { image: <base64 JPEG/PNG without data: prefix>, mime: "image/jpeg", cat?: "<category key>" }
// Header: Authorization: Bearer <Firebase ID token>
// Reply: { cat, conf, name, box }  — see shared/catalog.js normalizeResult()
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { buildPrompt, normalizeResult, parseLooseJson } from '../shared/catalog.js';

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);
const MAX_B64 = 3_000_000; // about 2.2 MB of image
const MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
// Tried in order; set GEMINI_MODEL in Vercel to pin one.
// gemini-3.1-flash-lite is on the Gemini API free tier, so it goes first.
const FALLBACK_MODELS = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite'];

async function verifyUser(req) {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!projectId || !token) return null;
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    return payload.sub || null;
  } catch {
    return null;
  }
}

async function askGemini(model, key, prompt, mime, image) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: image } }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
    }),
  });
  if (!r.ok) {
    const err = new Error(`gemini ${r.status}`);
    err.status = r.status;
    throw err;
  }
  const j = await r.json();
  const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  return parseLooseJson(text);
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'ai_not_configured' });

  const uid = await verifyUser(req);
  if (!uid) return res.status(401).json({ error: 'not_signed_in' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const image = body && typeof body.image === 'string' ? body.image : '';
  const mime = body && MIMES.has(body.mime) ? body.mime : 'image/jpeg';
  const cat = body && typeof body.cat === 'string' ? body.cat : null;
  if (!image || image.length > MAX_B64 || !/^[A-Za-z0-9+/=]+$/.test(image)) {
    return res.status(400).json({ error: 'bad_image' });
  }

  const prompt = buildPrompt(cat);
  const models = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : FALLBACK_MODELS;
  for (const model of models) {
    try {
      const raw = await askGemini(model, key, prompt, mime, image);
      return res.status(200).json(normalizeResult(raw, cat));
    } catch (e) {
      if (e.status === 429) return res.status(429).json({ error: 'rate_limited' });
      if (e.status === 404 || e.status === 400) continue; // model name not available: try the next one
      return res.status(502).json({ error: 'upstream_error' });
    }
  }
  return res.status(502).json({ error: 'no_model_available' });
}
