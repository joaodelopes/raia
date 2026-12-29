import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';

/** Cada ficheiro de textos tem as mesmas chaves e os mesmos buracos ({n}, {b}…) nas duas línguas. */
describe('textos', () => {
  it.each(readdirSync('src').filter(f => /^textos-.*\.ts$/.test(f)))('%s está completo em português e em inglês', async f => {
    const { pt, en } = (await import(`../src/${f.slice(0, -3)}.ts`)) as { pt: Record<string, string>; en: Record<string, string> };
    expect(Object.keys(en).sort()).toEqual(Object.keys(pt).sort());
    const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();
    for (const k of Object.keys(pt)) { expect(holes(en[k]), k).toEqual(holes(pt[k])); expect(pt[k].trim(), k).not.toBe(''); }
  });
});
