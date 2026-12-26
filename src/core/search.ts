/** Finds operations by their name: pure text matching, so that it can be tested without the page. */

export interface SearchEntry {
  mod: string;
  op: string;
  /** Names of the operation: in the language of the app first, then in English. */
  names: string[];
  /** Full names with abbreviations. */
  more: string[];
  /** Process and category. */
  group: string[];
}

/** Small letters without accents, words separated by one space: "Döküm (SLM)" → "dokum slm", "Işıkla" → "isikla". */
export const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** 0 = begins like that, 1 = its words begin like that, 2 = contains it, undefined = no match. */
function rank(text: string, query: string): number | undefined {
  if (text.startsWith(query)) return 0;
  const words = text.split(' ');
  const parts = query.split(' ');
  if (parts.every((p) => words.some((w) => w.startsWith(p)))) return 1;
  // inside a word, or written without the space ("lostfoam"); one or two letters are inside almost everything
  if (parts.every((p) => p.length > 2 && text.includes(p))) return 2;
  const joined = query.replace(/ /g, '');
  return joined.length > 3 && text.replace(/ /g, '').includes(joined) ? 2 : undefined;
}

/** Operations that fit the text, best first; equal ones stay in the order of the menu. Nothing typed, nothing found. */
export function search(entries: readonly SearchEntry[], text: string): SearchEntry[] {
  const query = fold(text);
  if (!query) return [];
  const found: { e: SearchEntry; r: number; i: number }[] = [];
  entries.forEach((e, i) => {
    const names = e.names.map(fold);
    let best = Infinity;
    for (const n of names) best = Math.min(best, rank(n, query) ?? Infinity);
    const group = e.group.map(fold);
    if (best < Infinity) {
      // "casting": the castings before the casting of plastics
      if (group.some((g) => (rank(g, query) ?? 2) < 2)) best -= 1.5;
    } else {
      // words of the name and of the process together: "bulk wire", "defects rolling"
      const r = rank([...names, ...e.more.map(fold), ...group].join(' '), query);
      if (r !== undefined) best = 3 + r;
    }
    if (best < Infinity) found.push({ e, r: best, i });
  });
  return found.sort((a, b) => a.r - b.r || a.i - b.i).map((f) => f.e);
}
