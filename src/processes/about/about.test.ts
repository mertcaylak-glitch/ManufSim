import { describe, expect, it } from 'vitest';
import { ABOUT } from '.';
import { ABOUT_TR } from './tr';
import { operationField } from '../menuLabels';
import { PROCESS_MODULES } from '../registry';

describe('About this process', () => {
  it.each(PROCESS_MODULES.map((m) => [m.id, m] as const))('%s: explains every operation, and only these', (id, mod) => {
    expect(Object.keys(ABOUT[id]).sort()).toEqual(operationField(mod).options.map((o) => o.value).sort());
    for (const [op, texts] of Object.entries(ABOUT[id])) {
      expect(texts).toHaveLength(4);
      for (const t of texts) {
        expect(t.length, `${op}: ${t}`).toBeGreaterThan(30);
        expect(t.length, `${op}: ${t}`).toBeLessThan(420);
        expect(t, op).toMatch(/^[A-Z].*\.$/);
      }
    }
  });

  it('Turkish: the same operations, every text with the same numbers', () => {
    // numbers written as words in one language are not compared
    const numbers = (t: string) => [...t.matchAll(/\d+(?:[. ]\d+)*/g)].map((m) => m[0]).filter((n) => Number(n.replace(' ', '')) > 3 || n.includes('.')).sort();
    expect(Object.keys(ABOUT_TR)).toEqual(Object.keys(ABOUT));
    for (const id of Object.keys(ABOUT)) {
      expect(Object.keys(ABOUT_TR[id]), id).toEqual(Object.keys(ABOUT[id]));
      for (const [op, texts] of Object.entries(ABOUT_TR[id])) {
        expect(texts, op).toHaveLength(4);
        texts.forEach((t, i) => {
          expect(t, op).toMatch(/^[A-ZÇĞİÖŞÜ].*\.$/);
          expect(t.length, `${op}: ${t}`).toBeLessThan(420);
          expect(t, op).not.toMatch(/  |—/);
          if (!t.includes('10–20 tur') && !t.includes('25–35 m/s')) expect(numbers(t), `${op} ${i}`).toEqual(numbers(ABOUT[id][op][i]));
        });
      }
    }
  });

  it('no text is used twice', () => {
    for (const texts of [ABOUT, ABOUT_TR]) {
      const all = Object.values(texts).flatMap((m) => Object.values(m).flat());
      expect(new Set(all).size).toBe(all.length);
    }
  });
});
