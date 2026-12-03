// POST /api/detect — every item in a photo: { image, mime, cat? } -> { items: [{ cat, conf, name, box }] }
import { buildDetectPrompt, normalizeItems } from '../shared/catalog.js';
import { verifyUser, readBody, B64 } from './_lib/auth.js';
import { askGemini } from './_lib/gemini.js';

const MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: 'ai_not_configured' });
  if (!(await verifyUser(req))) return res.status(401).json({ error: 'not_signed_in' });
  const body = readBody(req);
  const image = typeof body.image === 'string' ? body.image : '';
  const mime = MIMES.has(body.mime) ? body.mime : 'image/jpeg';
  const cat = typeof body.cat === 'string' ? body.cat : null;
  if (!image || image.length > 3_000_000 || !B64.test(image)) return res.status(400).json({ error: 'bad_image' });
  try {
    const raw = await askGemini(buildDetectPrompt(cat), mime, image);
    return res.status(200).json({ items: normalizeItems(raw, cat) });
  } catch (e) {
    return res.status(e.status === 429 ? 429 : 502).json({ error: e.status === 429 ? 'rate_limited' : 'upstream_error' });
  }
}
