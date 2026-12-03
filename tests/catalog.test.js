import { describe, it, expect } from 'vitest';
import { normalizeResult, parseLooseJson, buildPrompt, CATS, MATERIALS, CAT_KEYS } from '../shared/catalog.js';

describe('parseLooseJson', () => {
  it('reads plain JSON', () => {
    expect(parseLooseJson('{"category":"skirt"}')).toEqual({ category: 'skirt' });
  });
  it('reads JSON inside a code fence', () => {
    expect(parseLooseJson('```json\n{"category":"tee"}\n```')).toEqual({ category: 'tee' });
  });
  it('reads JSON with a sentence around it', () => {
    expect(parseLooseJson('Here you go: {"category":"bag"} hope it helps')).toEqual({ category: 'bag' });
  });
  it('returns null for garbage', () => {
    expect(parseLooseJson('no json here')).toBeNull();
    expect(parseLooseJson(null)).toBeNull();
  });
});

describe('normalizeResult', () => {
  it('keeps a valid answer', () => {
    const r = normalizeResult({ category: 'skirt', confidence: 0.9, name: '棕色格紋百褶短裙', box: [0.1, 0.2, 0.8, 0.9] });
    expect(r).toEqual({ cat: 'skirt', conf: 0.9, name: '棕色格紋百褶短裙', box: [0.1, 0.2, 0.8, 0.9] });
  });
  it('drops unknown categories and bad boxes', () => {
    const r = normalizeResult({ category: 'cape', confidence: 3, name: 5, box: [0, 0, 0.01, 1] });
    expect(r).toEqual({ cat: null, conf: 1, name: '', box: null });
  });
  it('respects the category the owner picked', () => {
    expect(normalizeResult({ category: 'tee' }, 'skirt').cat).toBe('skirt');
  });
  it('keeps "none" even when a category was picked', () => {
    expect(normalizeResult({ category: 'none' }, 'skirt').cat).toBe('none');
  });
  it('strips angle brackets and trims long names', () => {
    expect(normalizeResult({ category: 'tee', name: '<b>' + 'x'.repeat(40) }).name.length).toBe(24);
    expect(normalizeResult({ category: 'tee', name: '<img>' }).name).toBe('img');
  });
});

describe('catalog', () => {
  it('lists every category in the prompt', () => {
    const p = buildPrompt(null);
    for (const [k] of CATS) expect(p).toContain(`${k} = `);
  });
  it('every material uses a known category', () => {
    for (const [, , cat] of MATERIALS) expect(CAT_KEYS.has(cat)).toBe(true);
    expect(MATERIALS).toHaveLength(32);
  });
});
