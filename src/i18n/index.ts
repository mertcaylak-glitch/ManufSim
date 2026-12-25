/**
 * Language of the app. Modules, physics and tests speak English; the components that show a text translate it at the
 * last moment with `tr`. The dictionary (`tr/*.json`) is loaded only when Turkish is on.
 */
import { useSyncExternalStore } from 'react';
import { loadJSON, saveJSON } from '../core/persist';
import { keyOf, materialIn, numbersOf } from './key';
import { suffix } from './suffix';

export type Lang = 'en' | 'tr';

let lang: Lang = 'en';
let dict: Record<string, string> = {};
let scope = '';
const watchers = new Set<() => void>();

export const getLang = (): Lang => lang;
/** Re-renders the component when the language changes. */
export const useLang = (): Lang => useSyncExternalStore((f) => { watchers.add(f); return () => watchers.delete(f); }, getLang, getLang);

export async function setLang(next: Lang): Promise<void> {
  if (next === 'tr' && Object.keys(dict).length === 0) dict = (await import('./tr')).default;
  lang = next;
  saveJSON('lang', next);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
    document.title = tr('ManufSim · Manufacturing Process Simulator');
  }
  watchers.forEach((f) => f());
}

/** The language of the last visit; without the dictionary the app stays English. */
export const startLang = (): Promise<void> => (loadJSON<string>('lang') === 'tr' ? setLang('tr').catch(() => {}) : Promise.resolve());

/** The module on the screen: one English word can have another meaning in another module ("Feed"). */
export const setScope = (id: string): void => { scope = id; };


/** Puts numbers and the material name into a translation; `{2}` takes the second number, "#" the next one. */
export function fill(text: string, numbers: readonly string[], name = ''): string {
  let next = 0;
  return text
    .replace(/(%(?:(?:#|\{\d\})–)?)?(#|\{(\d)\})(?:'([a-zçğıöşü]+))?/g, (_, before: string | undefined, _slot, at: string | undefined, ending: string | undefined) => {
      let head = '';
      if (before) head = before.length > 1 ? `%${numbers[before[1] === '{' ? Number(before[2]) - 1 : next++] ?? ''}–` : '%';
      const n = numbers[at ? Number(at) - 1 : next++] ?? '';
      if (head === '%' && /^[+\-−]/.test(n)) return `${n[0]}%${n.slice(1)}${ending ? `'${suffix(n, ending, true)}` : ''}`;
      return head + n + (ending ? `'${suffix(n, ending, Boolean(before))}` : '');
    })
    .replace(/@/g, name);
}

// texts put together from pieces: sentences, then parts between semicolons and commas
const JOINTS: [(s: string) => string[], string][] = [
  [(s) => s.replace(/([.!?]) (?=[A-ZØΔ])/g, '$1\n').split('\n'), ' '],
  [(s) => s.split('; '), '; '],
  [(s) => s.split(', '), ', '],
];

// the same sentence with a smaller or larger unit: "# MN" for "# kN"
const UNIT = /(#|\{(\d)\}) ([kM]?)(N·m|N|W|J)(?![\w·])/g;
const PREFIX = ['', 'k', 'M'];

/** The entry of a text whose units have another prefix than in the dictionary, with the units of the text. */
function otherUnit(key: string, get: (key: string) => string | undefined): string | undefined {
  const units: { slot: number; p: string }[] = [];
  key.replace(UNIT, (all, _n, _at, p: string, _u, at: number) => (units.push({ slot: key.slice(0, at).split('#').length - 1, p }), all));
  if (units.length === 0 || units.length > 4) return undefined;
  for (let c = 0; c < 3 ** units.length; c++) {
    let i = 0;
    const t = get(key.replace(UNIT, (_, n: string, _at, _p, u: string) => `${n} ${PREFIX[Math.floor(c / 3 ** i++) % 3]}${u}`));
    if (t === undefined) continue;
    return t.replace(UNIT, (all, n: string, at: string | undefined, _p, u: string, pos: number) => {
      const slot = at ? Number(at) - 1 : t.slice(0, pos).split('#').length - 1;
      const own = units.find((x) => x.slot === slot);
      return own ? `${n} ${own.p}${u}` : all;
    });
  }
  return undefined;
}

/** "80 %" is written "%80". */
const percent = (s: string) => s.replace(/([+\-−]?)(\d[\d.,]*(?:–\d[\d.,]*)?) %/g, '$1%$2');

/** Translation of a text, or of all its pieces; undefined when a piece is not in the dictionary. */
export function find(s: string, where: string, words = dict): string | undefined {
  const get = (k: string) => words[`${where}|${k}`] ?? words[k];
  const key = keyOf(s);
  const t = get(key) ?? otherUnit(key, get);
  if (t !== undefined) {
    const name = materialIn(s);
    return fill(t, numbersOf(name ? s.split(name).join('@') : s), name && (find(name, where, words) ?? name));
  }
  for (const [split, joint] of JOINTS) {
    const parts = split(s);
    if (parts.length < 2) continue;
    const own = parts.map((p) => find(p, where, words));
    if (own.every((p) => p === undefined)) continue; // symbols only
    const out = own.map((p, i) => p ?? (/[A-Za-z]{3}/.test(parts[i]) ? undefined : percent(parts[i])));
    if (!out.includes(undefined)) return out.join(joint);
  }
  return undefined;
}

/** The text in the language of the app; a text without a translation stays as it is. */
export function tr<T extends string | undefined>(s: T, where = scope): T {
  if (lang === 'en' || !s) return s;
  const out = find(s.trim(), where);
  if (out === undefined) return percent(s) as T;
  // spaces at the ends matter between two pieces of a formula
  return `${/^\s*/.exec(s)![0]}${out}${/\s*$/.exec(s)![0]}` as T;
}

/** Words inside a formula. Symbols keep their letters. */
export const trTex = (tex: string): string => (lang === 'en' ? tex : tex.replace(/\\(text|textbf|textit)\{([^{}]*)\}/g, (_, cmd: string, words: string) => `\\${cmd}{${tr(words, 'tex')}}`));
