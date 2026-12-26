import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setLang } from '../i18n';
import { searchEntries } from '../processes/searchEntries';
import { fold, search, type SearchEntry } from './search';

const ids = (list: SearchEntry[]) => list.map((e) => `${e.mod}/${e.op}`);

describe('fold', () => {
  it('ignores Turkish letters, capitals and signs', () => {
    expect(fold('Döküm')).toBe('dokum');
    expect(fold('IŞIKLA İşleme, ĞÜÇ')).toBe('isikla isleme guc');
    expect(fold('  Laser powder bed (LPBF / SLM) ')).toBe('laser powder bed lpbf slm');
    expect(fold('V-die · K ve n')).toBe('v die k ve n');
    expect(fold(' –·( ')).toBe('');
  });
});

describe('order', () => {
  const e = (op: string, names: string[], group: string[] = [], more: string[] = []): SearchEntry => ({ mod: 'm', op, names, more, group });
  const list = [e('a', ['Tube drawing'], ['Bulk']), e('b', ['Deep drawing']), e('c', ['Redrawing']), e('d', ['Drawing a wire']), e('e', ['Cup'], ['drawing'])];
  it('begins, word begins, contains, other words', () => expect(search(list, 'drawing').map((x) => x.op)).toEqual(['d', 'a', 'b', 'c', 'e']));
  it('the name and the process fit: before a name that only begins like that', () =>
    expect(search([e('x', ['Casting & potting'], ['Plastics']), e('y', ['Sand casting'], ['Metal casting']), e('z', ['Mold'], ['Metal casting'])], 'casting').map((x) => x.op)).toEqual(['y', 'x', 'z']));
  it('several words in any order, also from name and process', () => {
    expect(search(list, 'draw tube').map((x) => x.op)).toEqual(['a']);
    expect(search(list, 'bulk tube').map((x) => x.op)).toEqual(['a']);
    expect(search(list, 'tube wire')).toEqual([]);
  });
  it('without the space', () => expect(search(list, 'deepdraw').map((x) => x.op)).toEqual(['b']));
  it('short texts only at the beginning of a word', () => {
    expect(search(list, 'aw')).toEqual([]);
    expect(search(list, 'cu').map((x) => x.op)).toEqual(['e']);
  });
  it('nothing typed, nothing found', () => {
    for (const q of ['', '   ', '-', '(']) expect(search(list, q)).toEqual([]);
    expect(search(list, 'zzz')).toEqual([]);
  });
});

describe.each(['en', 'tr'] as const)('all operations, %s', (lang) => {
  let entries: SearchEntry[] = [];
  beforeAll(async () => {
    await setLang(lang);
    entries = searchEntries();
  });
  afterAll(() => setLang('en'));

  it('every operation is found by each of its names, whatever the letters', () => {
    expect(entries.length).toBe(228);
    for (const e of entries)
      for (const name of e.names)
        for (const typed of [name, fold(name), name.toUpperCase()]) {
          const place = search(entries, typed).indexOf(e);
          expect(place, `${typed} → ${e.mod}/${e.op}`).toBeGreaterThanOrEqual(0);
          // the same name can exist in two processes ("Defects", "Ironing")
          expect(place, `${typed} → ${e.mod}/${e.op}`).toBeLessThan(6);
        }
  });
  it('abbreviations and English names', () => {
    expect(ids(search(entries, 'slm'))).toContain('additive/lpbf');
    expect(ids(search(entries, 'fdm'))[0]).toBe('additive/fff');
    expect(ids(search(entries, 'cmp'))[0]).toBe('abrasivex/cmp');
    expect(ids(search(entries, 'wire edm'))[0]).toBe('nontrad/wire_edm');
    expect(ids(search(entries, 'deep draw'))[0]).toBe('sheet/deep_drawing');
    expect(ids(search(entries, 'turning'))[0]).toBe('machining/turning');
    expect(ids(search(entries, lang === 'tr' ? 'kola' : 'cola'))[0]).toBe('product/can');
    expect(ids(search(entries, 'pet'))).toContain('product/bottle');
  });
  it('a category lists its operations', () => {
    const found = search(entries, lang === 'tr' ? 'dokum' : 'casting');
    for (const e of entries.filter((x) => x.mod === 'casting')) expect(found).toContain(e);
    expect(found[0].mod).toBe('casting');
  });
});
