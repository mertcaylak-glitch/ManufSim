import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FILMS } from '../film/films';
import { aboutHeadings } from '../processes/about';
import { menuLabel, operationField } from '../processes/menuLabels';
import { NAV_LABELS, PROCESS_MODULES } from '../processes/registry';
import { CATEGORY_LABELS } from '../core/types';
import { PRODUCTS, PRODUCTS_LABEL } from '../products';
import { collectModule, collectShared, type Found } from './collect';
import { fill, find, setLang, tr } from '.';
import { suffix } from './suffix';
import dict from './tr';

const known = (s: string, where = '') => find(s, where, dict) !== undefined;

/** Units, symbols and names that are the same in both languages. */
const SAME = new Set(('mm cm dm km kN MN MPa GPa kPa kW MW kJ MJ kg cm³ rpm min max log exp sin cos tan MRR EDM ECM LDR FLD UTS HB HRC HV HK DC GF RA EL OD RD TD MD PE IT Re Ra av avg el tr th in rad kHz mW mA kV mJ pL Pa sccm ln ΔT BUR II ms gh ØD ØD₁ DN pN dh dt').split(' '));
const words = (s: string) => (s.match(/[A-Za-zÀ-ž]+/g) ?? []).filter((w) => w.length > 1 && !SAME.has(w));
/** Symbols with an index (D_avg, v_die) and exponents are not words. */
const needsWords = (key: string) => words(key.replace(/@/g, '').replace(/[A-Za-zÀ-žα-ωΑ-ΩØσεΔ̄̇]+_[A-Za-z0-9]+/g, ' ').replace(/·|⁻|\//g, ' '));

// a longer search for texts without a translation: VITE_SWEEP=2000 VITE_SEED=3 npx vitest run src/i18n
const SWEEP = Number(import.meta.env.VITE_SWEEP ?? 60), SEED = Number(import.meta.env.VITE_SEED ?? 7);

describe('every text has a Turkish one', () => {
  const missing = (found: Found, id: string) => [...found.keys()].filter((k) => !known(k, id) && needsWords(k).length > 0);
  it('materials', () => expect(missing(collectShared(), '')).toEqual([]));
  it.each(PROCESS_MODULES.map((m) => [m.id, m] as const))('%s', (id, mod) => expect(missing(collectModule(mod, SWEEP, SEED), id)).toEqual([]), 600_000);
  it('menu', () => {
    const all = [...Object.values(NAV_LABELS), ...Object.values(CATEGORY_LABELS), PRODUCTS_LABEL, ...PRODUCTS.map((p) => p.name), ...PROCESS_MODULES.flatMap((m) => operationField(m).options.map((o) => menuLabel(m, o.value)))];
    expect(all.filter((s) => !known(s, 'menu') && !['ECM', 'CMP', 'FFF / FDM'].includes(s))).toEqual([]);
    for (const m of PROCESS_MODULES) {
      const names = operationField(m).options.map((o) => dict[menuLabel(m, o.value)] ?? o.value);
      expect(new Set(names).size, m.id).toBe(names.length);
      for (const n of names) expect(n.length, n).toBeLessThanOrEqual(29);
    }
  });
  it('film', () => {
    const sources = import.meta.glob<string>(['../film/**/*.ts', '!../film/**/*.test.ts'], { eager: true, query: '?raw', import: 'default' });
    const labels = Object.values(sources).flatMap((src) => [...src.matchAll(/\bL\((\[[^\]]+\]|'[^']+')/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])));
    // every label begins with its text, so that this search finds it
    for (const src of Object.values(sources)) expect([...src.matchAll(/\bL\((?!['[])/g)]).toEqual([]);
    expect(labels.length).toBeGreaterThan(200);
    const all = [...labels, ...Object.values(FILMS).flatMap((f) => [f.title, ...f.chapters.flatMap((c) => [c.title, c.text, c.ref ?? f.title])])];
    expect(all.filter((s) => !known(s, 'film') && !/^[\d.]+ mm$/.test(s))).toEqual([]);
  });
  it('buttons and headings', () => {
    const files = import.meta.glob<string>(['../App.tsx', '../components/**/*.tsx', '../processes/**/*.tsx'], { eager: true, query: '?raw', import: 'default' });
    const found = Object.values(files).flatMap((src) => [...src.matchAll(/\btr\(([^()]*)\)/g)].flatMap((m) => [...m[1].matchAll(/(["'])((?:(?!\1).)+)\1/g)].map((x) => x[2])));
    found.push(...aboutHeadings('casting'), ...aboutHeadings('castdefects'));
    expect(found.length).toBeGreaterThan(50);
    expect(found.filter((s) => !known(s) && !known(s, 'ui') && !['ui', 'film', 'menu', 'Show', 'Hide', ' : '].includes(s))).toEqual([]);
  });
});

describe('dictionary', () => {
  it('uses every number and name of the English text', () => {
    const bad = Object.entries(dict).filter(([k, t]) => {
      const n = k.replace(/^[a-z]+\|/, '').split('#').length - 1;
      const at = [...t.matchAll(/\{(\d)\}/g)].map((m) => Number(m[1])).sort();
      const ok = at.length ? !t.includes('#') && at.join() === Array.from({ length: n }, (_, i) => i + 1).join() : t.split('#').length - 1 === n;
      return !ok || k.includes('@') !== t.includes('@') || !t.trim();
    });
    expect(bad).toEqual([]);
  });
  it('every number keeps its unit', () => {
    // "14.1 mm for 90°" must not become "14.1° için 90 mm"
    const UNIT = /^(?:'[a-zçğıöşü]+)?[ -]?(mm\/min|mm\/rev|mm²|mm³|cm³|mm|cm|µm|nm|µs|ms|m\/min|m\/s|m²|[MGk]?Pa|[Mk]?N·m|[Mk]?N|[Mk]?W|[Mk]?J|kg|rpm|min|°C|°|K|s|h|m|g|V|A|T|t|D|%)(?![A-Za-zçğıöşüÇĞİÖŞÜ])/;
    const units = (s: string, percentFirst: boolean) => {
      const out: string[] = []; let next = 0;
      for (const m of s.matchAll(/#|\{(\d)\}/g)) {
        const u = percentFirst && /%(?:(?:#|\{\d\})–)?$/.test(s.slice(0, m.index)) ? '%' : UNIT.exec(s.slice(m.index + m[0].length))?.[1] ?? '';
        out[m[1] ? Number(m[1]) - 1 : next++] = u;
      }
      return out;
    };
    const bad = Object.entries(dict).filter(([k, t]) => {
      const en = units(k.replace(/^[a-z]+\|/, ''), false), own = units(t, true);
      return en.length > 1 && en.some((u, i) => u !== own[i] && u && own[i]);
    });
    expect(bad).toEqual([]);
  });
});

describe('translating', () => {
  beforeAll(() => setLang('tr'));
  afterAll(() => setLang('en'));
  it('keeps numbers, names and spaces', () => {
    expect(tr('Depth of cut d must be smaller than the workpiece radius D/2.')).toBe("Talaş derinliği d, parça yarıçapı D/2'den küçük olmalıdır.");
    expect(tr(' removed ')).toBe(' kaldırılan ');
    expect(tr('12.5 %')).toBe('%12.5');
    expect(tr('e₁ = 18.8 %, e₂ = -6.32 %')).toBe('e₁ = %18.8, e₂ = -%6.32');
    expect(tr('no such text')).toBe('no such text');
    expect(tr('Feed', 'machx')).toBe('İlerleme');
    expect(tr('Feed', 'sheetx')).toBe('Besleme');
  });
  it('puts pieces together and accepts other units', () => {
    expect(tr('Required force 12.4 kN exceeds the press capacity 1.5 MN. Or use a billet with D₀ ≤ 40 mm.')).toBe("Gerekli kuvvet 12.4 kN, pres kapasitesi 1.5 MN'yi aşıyor. Veya D₀ ≤ 40 mm takoz kullanın.");
    expect(tr('Die cone shortened, thin wall enlarged')).toBe('Kalıp konisi kısaltılmış, ince cidar büyütülmüş');
    expect(tr('Die cone shortened, unknown words')).toBe('Die cone shortened, unknown words');
  });
  it('fills in another order and picks the ending', () => {
    expect(fill('{2} için {1}', ['5', '7'])).toBe('7 için 5');
    expect(fill("t'nin %#'i", ['20'])).toBe("t'nin %20'si");
    expect(fill("%#–#'i", ['5', '6'])).toBe("%5–6'sı");
    expect(fill("ortalama #'i", ['16'])).toBe("ortalama 16'yı");
  });
  it('endings follow the spoken number', () => {
    const own = { 1: 'i', 2: 'si', 3: 'ü', 4: 'ü', 5: 'i', 6: 'sı', 7: 'si', 8: 'i', 9: 'u', 10: 'u', 20: 'si', 30: 'u', 40: 'ı', 50: 'si', 60: 'ı', 70: 'i', 80: 'i', 90: 'ı', 100: 'ü', 1000: 'i', 0: 'ı', '2.5': 'i', '0.40': 'ı', '12.06': 'sı' };
    for (const [n, e] of Object.entries(own)) expect(suffix(n, 'i', true), n).toBe(e);
    expect([3, 6, 40, 100].map((n) => suffix(String(n), 'de'))).toEqual(['te', 'da', 'ta', 'de']);
    expect([2, 6, 9].map((n) => suffix(String(n), 'e'))).toEqual(['ye', 'ya', 'a']);
    expect([2, 3, 10].map((n) => suffix(String(n), 'nin'))).toEqual(['nin', 'ün', 'un']);
  });
});

it('no lookbehind in the app: WebKit before Safari 16.4 would not start it', () => {
  const sources = import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  expect(Object.keys(sources).length).toBeGreaterThan(100);
  expect(Object.keys(sources).filter((f) => /\(\?<[=!]/.test(sources[f]))).toEqual([]);
});
