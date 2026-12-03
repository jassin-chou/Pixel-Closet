import { parseLooseJson } from '../../shared/catalog.js';

// gemini-3.1-flash-lite is on the Gemini API free tier, so it goes first.
const FALLBACK_MODELS = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite'];

async function once(model, key, prompt, mime, image) {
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
  return parseLooseJson((j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''));
}

/** Ask Gemini about one image; tries the free model first. Throws {status}. */
export async function askGemini(prompt, mime, image) {
  const key = process.env.GEMINI_API_KEY;
  const models = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : FALLBACK_MODELS;
  let last = null;
  for (const model of models) {
    try {
      return await once(model, key, prompt, mime, image);
    } catch (e) {
      last = e;
      if (e.status === 429) throw e;
      if (e.status === 404 || e.status === 400) continue;
      throw e;
    }
  }
  throw last || new Error('no model');
}
