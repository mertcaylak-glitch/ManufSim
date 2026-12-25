/**
 * Turkish case endings after a number follow the way it is spoken: %20'si, %30'u, %40'ı. The dictionary writes one
 * generic form ("%#'i"), the right one is chosen here from the last spoken word.
 */
interface Word { v: 'ı' | 'i' | 'u' | 'ü'; /** ends in a vowel */ open?: boolean; /** ends in a voiceless consonant */ hard?: boolean }
const ONES: Word[] = [{ v: 'ı' }, { v: 'i' }, { v: 'i', open: true }, { v: 'ü', hard: true }, { v: 'ü', hard: true }, { v: 'i', hard: true }, { v: 'ı', open: true }, { v: 'i', open: true }, { v: 'i' }, { v: 'u' }];
const TENS: Word[] = [{ v: 'ı' }, { v: 'u' }, { v: 'i', open: true }, { v: 'u' }, { v: 'ı', hard: true }, { v: 'i', open: true }, { v: 'ı', hard: true }, { v: 'i', hard: true }, { v: 'i' }, { v: 'ı' }];

function lastWord(num: string): Word {
  const [, whole, frac, exp] = /^[+\-−]?(\d+(?:,\d{3})*)(?:[.,](\d+))?(?:e[+-]?(\d+))?$/.exec(num) ?? [];
  const n = Number((exp ?? frac ?? whole ?? '0').replace(/,/g, ''));
  if (n % 10) return ONES[n % 10];
  if (n % 100) return TENS[(n % 100) / 10];
  if (n === 0) return ONES[0];
  return n % 1000 ? { v: 'ü' } : n % 1e6 ? { v: 'i' } : { v: 'u' }; // yüz, bin, milyon
}

/** Ending for a number: `percent` marks "%20'si" (possessive), otherwise "'i" is the object case. */
export function suffix(num: string, ending: string, percent = false): string {
  const w = lastWord(num);
  const back = w.v === 'ı' || w.v === 'u';
  const e = back ? 'a' : 'e';
  const d = w.hard ? 't' : 'd';
  const own = (w.open ? (percent ? 's' : 'y') : '') + w.v;
  switch (ending) {
    case 'i': case 'yi': return own;
    case 'idir': return `${own}d${w.v}r`;
    case 'e': case 'ye': return (w.open ? 'y' : '') + e;
    case 'de': case 'te': return d + e;
    case 'deki': case 'teki': return `${d}${e}ki`;
    case 'den': case 'ten': return `${d}${e}n`;
    case 'nin': case 'in': return `${w.open ? 'n' : ''}${w.v}n`;
    default: return ending;
  }
}
