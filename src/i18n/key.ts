import { MATERIALS } from '../materials/materials';

/** Numbers inside a text: they stay as they are, so one entry of the dictionary serves every value. */
const NUM = /[+\-−]?\d+(?:[.,]\d+)*(?:e[+-]?\d+|×10[⁻⁰¹²³⁴-⁹]+)?/g;
/** Is the character before a sign the end of a value? Then "5-8" is a range. (No lookbehind: WebKit before 16.4 cannot read it.) */
const VALUE_END = /[\w)²³°%]/;
const eachNumber = (s: string, use: (n: string) => string) =>
  s.replace(NUM, (n: string, at: number) => (/^\d/.test(n) || at === 0 || !VALUE_END.test(s[at - 1]) ? use(n) : n[0] + use(n.slice(1))));

// the longest name first: "Aluminum 5052-O (Sheet Alloy)" before a shorter name inside it
const NAMES = MATERIALS.map((m) => m.name).sort((a, b) => b.length - a.length);

/** A grinding wheel code such as A54-J8V: its letters change with the inputs. */
const CODE = /\b[ABCD]\d+-[A-Z]\d+[A-Z]\b/;

/** The material (or wheel code) named inside a longer text, if any. */
export const materialIn = (s: string): string | undefined => NAMES.find((n) => n.length < s.length && s.includes(n)) ?? (s.includes('-') ? CODE.exec(s)?.[0] : undefined);

/** Dictionary key of a text: every number becomes "#", the name of a material (or a wheel code) inside a longer text "@". */
export const keyOf = (s: string): string => {
  const name = materialIn(s);
  return eachNumber((name ? s.split(name).join('@') : s).trim(), () => '#');
};
export const numbersOf = (s: string): string[] => {
  const out: string[] = [];
  eachNumber(s, (n) => (out.push(n), n));
  return out;
};
