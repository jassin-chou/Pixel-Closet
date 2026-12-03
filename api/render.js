// POST /api/render — redraw one item as a pixel sprite in the closet's style.
// Body: { image: <base64 JPEG crop, max 512 px>, cat, name } -> { image: <base64>, mime }
// Uses Cloudflare Workers AI (FLUX.2 [klein]) through its REST API; the free daily allowance covers personal use.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildRenderPrompt, refsFor, CAT_KEYS } from '../shared/catalog.js';
import { verifyUser, readBody, B64 } from './_lib/auth.js';

const REF_DIR = path.join(process.cwd(), 'refs');

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  const account = process.env.CF_ACCOUNT_ID;
  const token = process.env.CF_API_TOKEN;
  if (!account || !token) return res.status(503).json({ error: 'render_not_configured' });
  if (!(await verifyUser(req))) return res.status(401).json({ error: 'not_signed_in' });

  const body = readBody(req);
  const image = typeof body.image === 'string' ? body.image : '';
  const cat = CAT_KEYS.has(body.cat) ? body.cat : 'tee';
  const name = typeof body.name === 'string' ? body.name : '';
  if (!image || image.length > 1_500_000 || !B64.test(image)) return res.status(400).json({ error: 'bad_image' });

  const model = process.env.CF_IMAGE_MODEL || '@cf/black-forest-labs/flux-2-klein-4b';
  const form = new FormData();
  form.append('prompt', buildRenderPrompt(cat, name));
  form.append('input_image_0', new Blob([Buffer.from(image, 'base64')], { type: 'image/jpeg' }), 'item.jpg');
  let n = 1;
  for (const id of refsFor(cat)) {
    try {
      const buf = await readFile(path.join(REF_DIR, `${id}.png`));
      form.append(`input_image_${n++}`, new Blob([buf], { type: 'image/png' }), `${id}.png`);
    } catch {
      /* a missing example is fine */
    }
  }
  form.append('width', '768');
  form.append('height', '768');

  let r;
  try {
    r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${model}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
  } catch {
    return res.status(502).json({ error: 'upstream_error' });
  }
  const j = await r.json().catch(() => null);
  if (r.status === 429) return res.status(429).json({ error: 'rate_limited' });
  if (!r.ok || !j || !j.result || typeof j.result.image !== 'string') {
    const code = j && Array.isArray(j.errors) && j.errors[0] ? j.errors[0].code : null;
    if (code === 3030) return res.status(422).json({ error: 'refused' });
    if (code === 4006 || code === 3036) return res.status(429).json({ error: 'rate_limited' });
    return res.status(502).json({ error: 'upstream_error' });
  }
  const out = j.result.image.replace(/^data:image\/\w+;base64,/, '');
  const mime = out.startsWith('/9j/') ? 'image/jpeg' : out.startsWith('UklG') ? 'image/webp' : 'image/png';
  return res.status(200).json({ image: out, mime });
}
