import { describe, it, expect, beforeEach } from 'vitest';
import handler from '../api/classify.js';

function call(req) {
  return new Promise((resolve) => {
    const res = {
      code: 200, headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.code = c; return this; },
      json(b) { resolve({ code: this.code, body: b }); return this; },
    };
    handler({ method: 'POST', headers: {}, body: {}, ...req }, res);
  });
}

describe('/api/classify', () => {
  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    process.env.FIREBASE_PROJECT_ID = 'demo-project';
  });
  it('rejects other methods', async () => {
    expect((await call({ method: 'GET' })).code).toBe(405);
  });
  it('says AI is off when no Gemini key is set', async () => {
    expect((await call({})).code).toBe(503);
  });
  it('needs a signed-in user', async () => {
    process.env.GEMINI_API_KEY = 'x';
    const r = await call({ headers: {}, body: { image: 'AAAA' } });
    expect(r.code).toBe(401);
  });
  it('refuses a forged token', async () => {
    process.env.GEMINI_API_KEY = 'x';
    const r = await call({ headers: { authorization: 'Bearer abc.def.ghi' }, body: { image: 'AAAA' } });
    expect(r.code).toBe(401);
  });
});
