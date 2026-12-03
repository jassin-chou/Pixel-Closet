import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { normalizeItems, buildDetectPrompt, buildRenderPrompt, refsFor, CATS } from '../shared/catalog.js';

describe('normalizeItems', () => {
  it('keeps valid items and drops junk', () => {
    const r = normalizeItems({ items: [
      { category: 'sweater', confidence: 0.9, name: '黑色大學T', box: [0, 0, 0.6, 0.8] },
      { category: 'none' },
      { category: 'cape' },
      { category: 'skirt', name: '格紋裙' },
    ] });
    expect(r.map((x) => x.cat)).toEqual(['sweater', 'skirt']);
    expect(r[0].box).toEqual([0, 0, 0.6, 0.8]);
  });
  it('caps at six items', () => {
    const many = Array.from({ length: 9 }, () => ({ category: 'tee' }));
    expect(normalizeItems({ items: many })).toHaveLength(6);
  });
  it('accepts a bare array and survives garbage', () => {
    expect(normalizeItems([{ category: 'bag' }])).toHaveLength(1);
    expect(normalizeItems(null)).toEqual([]);
  });
  it('forces the category the owner picked', () => {
    expect(normalizeItems({ items: [{ category: 'tee' }] }, 'skirt')[0].cat).toBe('skirt');
  });
});

describe('prompts and style examples', () => {
  it('detect prompt asks for separate garments, or only the picked one', () => {
    expect(buildDetectPrompt(null)).toContain('separately');
    expect(buildDetectPrompt('skirt')).toContain('Return only');
  });
  it('render prompt names the item and strips odd characters from the name', () => {
    const p = buildRenderPrompt('skirt', '棕色<script>格紋裙');
    expect(p).toContain('skirt');
    expect(p).not.toContain('<');
  });
  it('every category has two style examples that exist on disk', () => {
    for (const [k] of CATS) {
      const ids = refsFor(k);
      expect(ids).toHaveLength(2);
      for (const id of ids) expect(existsSync(`refs/${id}.png`)).toBe(true);
    }
  });
});
