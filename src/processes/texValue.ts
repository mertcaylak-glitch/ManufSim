/**
 * Reads the numbers of a worked solution back: splits a formula at its equals signs and evaluates every part that
 * contains nothing but numbers. Only for the tests, which compare the parts of each equation with each other.
 */

/** Value with the uncertainty that the rounding of the numbers shown brings along. */
export interface Part {
  tex: string;
  /** Null: the part contains symbols. */
  value: number | null;
  /** Largest deviation caused by rounded digits. */
  tol: number;
  unit: string;
}

const UNITS: Record<string, number> = {
  m: 1, cm: 1e-2, mm: 1e-3, 'μm': 1e-6, nm: 1e-9, pL: 1e-15,
  s: 1, ms: 1e-3, 'μs': 1e-6, min: 60, h: 3600,
  g: 1e-3, kg: 1, N: 1, kN: 1e3, MN: 1e6, kgf: 9.81, t: 9810, metrictons: 9810, metricton: 9810,
  Pa: 1, kPa: 1e3, MPa: 1e6, GPa: 1e9, J: 1, mJ: 1e-3, kJ: 1e3, MJ: 1e6, W: 1, kW: 1e3, MW: 1e6,
  rpm: 1, rev: 1, '%': 0.01, '°': Math.PI / 180, rad: 1, mrad: 1e-3, '°C': 1, K: 1, A: 1, V: 1, '$': 1,
};
/** Factor to the basic units; null for a unit that is not in the table. */
export function unitFactor(unit: string): number | null {
  const u = unit
    .replace(/\\mu\s*/g, 'μ')
    .replace(/\\cdot|·/g, '*')
    .replace(/\^\\circ|°/g, '°')
    .replace(/\\/g, '');
  if (!u) return null;
  let f = 1;
  let sign = 1;
  for (const p of u.split(/([*/()])/)) {
    if (p === '/') sign = -1;
    else if (p === ')') sign = 1;
    else if (p && p !== '*' && p !== '(') {
      const m = /^([^\d^]+)(?:\^?(-?\d+))?$/.exec(p);
      if (!m || !(m[1] in UNITS)) return null;
      f *= Math.pow(UNITS[m[1]], sign * Number(m[2] ?? 1));
      if (!u.includes('(')) sign = 1;
    }
  }
  return f;
}

type Tok = { t: 'num'; v: number; d: number } | { t: 'cmd'; v: string } | { t: 'ch'; v: string } | { t: 'unit'; v: string };

const SPACE = /^(\\[,;:! ]|\\quad|\\qquad|~|\s)+/;
const IGNORE = /^\\(left|right|displaystyle|textstyle|big|Big|bigg|Bigg|bigl|bigr|Bigl|Bigr|limits)(?![a-zA-Z])/;

/** Half a unit of the last digit shown; numbers with one or two digits count as exact up to the fourth digit. */
function rounding(s: string): number {
  const digits = s.replace('.', '').replace(/^0+/, '').length;
  const decimals = s.includes('.') ? s.length - s.indexOf('.') - 1 : 0;
  const x = Math.abs(Number(s));
  if (x === 0) return 0;
  const fourth = 0.5 * Math.pow(10, Math.floor(Math.log10(x)) - 3);
  return digits >= 3 ? Math.max(fourth, 0.5 * Math.pow(10, -decimals) * (decimals > 0 ? 1 : 0)) : fourth;
}

function tokens(tex: string): Tok[] | null {
  const out: Tok[] = [];
  let s = tex;
  while (s) {
    let m = SPACE.exec(s) ?? IGNORE.exec(s);
    if (m) {
      s = s.slice(m[0].length);
      const before = out[out.length - 1];
      // a remark after a wide space: 0.196 (19.6 %)
      if (/\\;/.test(m[0]) && /^(\\left)?\(/.test(s) && (before?.t === 'num' || before?.t === 'unit')) return out;
      continue;
    }
    if ((m = /^\d+(?:\.\d+)?/.exec(s))) {
      const p = /^\s*\\times\s*10\^(?:\{(-?\d+)\}|(\d))/.exec(s.slice(m[0].length));
      const f = p ? Math.pow(10, Number(p[1] ?? p[2])) : 1;
      out.push({ t: 'num', v: Number(m[0]) * f, d: rounding(m[0]) * f });
      s = s.slice(m[0].length + (p?.[0].length ?? 0));
      continue;
    }
    // a unit, with its exponents; a remark in words or in parentheses after it is left out
    if ((m = /^(?:\\%|(?:\\mu\s*)?\\text\{[^{}]*\}(?:\^\{?-?\d\}?)?(?:\s*(?:\\cdot|\/)\s*\\text\{[^{}]*\}(?:\^\{?-?\d\}?)?|\/\(\\text\{[^{}]*\}\\cdot\s*\\text\{[^{}]*\}\))*)/.exec(s))) {
      const u = m[0].replace(/\\text|[{}\s]|\\(?=%)/g, '');
      s = s.slice(m[0].length);
      const rest = s.replace(/^(\\[,;: ]|\s)+/, '');
      if (/^(\\times|\\cdot|[+\-/)}]|\\right|$)/.test(rest)) out.push({ t: 'unit', v: u });
      else if (/^(\(|\\text\{|\\left|\\;)/.test(rest)) {
        out.push({ t: 'unit', v: u });
        return out;
      } else return null;
      continue;
    }
    if ((m = /^\\[a-zA-Z]+/.exec(s))) {
      out.push({ t: 'cmd', v: m[0].slice(1) });
      s = s.slice(m[0].length);
      continue;
    }
    if ((m = /^\\[{}|]/.exec(s))) {
      out.push({ t: 'ch', v: m[0][1] === '{' ? '(' : m[0][1] === '}' ? ')' : '|' });
      s = s.slice(2);
      continue;
    }
    if ('+-−*/^_{}()[]|'.includes(s[0])) {
      out.push({ t: 'ch', v: s[0] === '−' ? '-' : s[0] === '[' ? '(' : s[0] === ']' ? ')' : s[0] });
      s = s.slice(1);
      continue;
    }
    if (s[0] === 'e' && /^e\s*\^/.test(s)) {
      out.push({ t: 'num', v: Math.E, d: 0 });
      s = s.slice(1);
      continue;
    }
    return null;
  }
  return out;
}

const FUNCS: Record<string, (x: number) => number> = {
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  cot: (x) => 1 / Math.tan(x),
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  arcsin: Math.asin,
  arccos: Math.acos,
  arctan: Math.atan,
};
const INVERSE: Record<string, (x: number) => number> = { sin: Math.asin, cos: Math.acos, tan: Math.atan, cosh: Math.acosh };

class Symbolic extends Error {}

/** Evaluates the tokens; `shift` gives the deviation used for every number in turn. */
function evaluate(toks: Tok[], shift: (i: number) => number): number {
  let i = 0;
  const peek = () => toks[i];
  const isCh = (c: string) => peek()?.t === 'ch' && peek().v === c;
  const isCmd = (...c: string[]) => peek()?.t === 'cmd' && c.includes(peek().v as string);
  const need = (c: string) => {
    if (!isCh(c)) throw new Symbolic(`expected ${c}`);
    i++;
  };
  const arg = (): number => {
    if (isCh('{')) {
      i++;
      const v = sum();
      need('}');
      return v;
    }
    // a single digit or symbol without braces
    return atom();
  };
  const atom = (): number => {
    const k = peek();
    if (!k) throw new Symbolic('end');
    if (k.t === 'num') {
      const v = k.v + shift(i);
      i++;
      return v;
    }
    if (k.t === 'cmd') {
      i++;
      if (k.v === 'pi') return Math.PI;
      if (k.v === 'infty') return Infinity;
      if (['frac', 'tfrac', 'dfrac'].includes(k.v)) return arg() / arg();
      if (k.v === 'sqrt') {
        if (isCh('(')) {
          // \sqrt[n]{x}: square brackets arrive as round ones
          i++;
          const n = sum();
          need(')');
          const x = arg();
          return n % 2 === 1 ? Math.sign(x) * Math.pow(Math.abs(x), 1 / n) : Math.pow(x, 1 / n);
        }
        return Math.sqrt(arg());
      }
      if (k.v === 'min' || k.v === 'max' || k.v === 'log_') throw new Symbolic(k.v);
      if (k.v in FUNCS) {
        let f = FUNCS[k.v];
        let p = 1;
        if (isCh('_')) {
          i++;
          const base = arg();
          f = (x) => Math.log(x) / Math.log(base);
        }
        if (isCh('^')) {
          i++;
          const e = arg();
          if (e === -1 && k.v in INVERSE) f = INVERSE[k.v];
          else p = e;
        }
        return Math.pow(f(factor(true)), p);
      }
      if (k.v === 'lfloor' || k.v === 'lceil') {
        const v = sum();
        if (!isCmd('rfloor', 'rceil')) throw new Symbolic('floor');
        i++;
        return k.v === 'lfloor' ? Math.floor(v + 1e-9) : Math.ceil(v - 1e-9);
      }
      throw new Symbolic(k.v);
    }
    if (isCh('(') || isCh('{')) {
      const close = k.v === '(' ? ')' : '}';
      i++;
      const v = sum();
      need(close);
      return v;
    }
    if (isCh('|')) {
      i++;
      const v = sum();
      need('|');
      return Math.abs(v);
    }
    throw new Symbolic(String((k as { v: unknown }).v));
  };
  /** An atom with its exponents and degree sign. In the argument of a function without parentheses the product goes on. */
  const power = (): number => {
    let v = atom();
    while (isCh('^')) {
      i++;
      if (isCmd('circ') || (isCh('{') && toks[i + 1]?.t === 'cmd' && toks[i + 1].v === 'circ')) {
        if (isCh('{')) {
          i += 2;
          need('}');
        } else i++;
        v = (v * Math.PI) / 180;
        continue;
      }
      v = Math.pow(v, isCh('-') ? (i++, -arg()) : arg());
    }
    return v;
  };
  const factor = (inFunction = false): number => {
    if (isCh('-')) {
      i++;
      return -factor(inFunction);
    }
    return power();
  };
  const startsFactor = () => {
    const k = peek();
    return !!k && (k.t === 'num' || (k.t === 'ch' && ['(', '{'].includes(k.v)) || (k.t === 'cmd' && !['times', 'cdot', 'div', 'rfloor', 'rceil', 'pm'].includes(k.v)));
  };
  const product = (): number => {
    let v = factor();
    for (;;) {
      if (isCmd('times', 'cdot')) {
        i++;
        v *= factor();
      } else if (isCmd('div') || isCh('/')) {
        i++;
        v /= factor();
      } else if (startsFactor()) v *= power();
      else return v;
    }
  };
  const sum = (): number => {
    let v = isCh('+') ? (i++, product()) : product();
    for (;;) {
      if (isCh('+')) {
        i++;
        v += product();
      } else if (isCh('-')) {
        i++;
        v -= product();
      } else return v;
    }
  };
  const v = sum();
  if (i < toks.length) throw new Symbolic('rest');
  return v;
}

export function readPart(tex: string): Part {
  const all = tokens(tex.trim());
  const none = { tex: tex.trim(), value: null, tol: 0, unit: '' };
  if (!all?.length) return none;
  // a value with its unit: the unit is kept. Units inside a longer calculation multiply the number before them.
  const last = all[all.length - 1];
  const count = all.filter((k) => k.t === 'unit').length;
  let unit = '';
  let toks = all;
  if (count === 1 && last.t === 'unit') {
    unit = last.v;
    toks = all.slice(0, -1);
  } else if (count > 0) {
    unit = 'SI';
    toks = all.flatMap((k): Tok[] => {
      if (k.t !== 'unit') return [k];
      const f = unitFactor(k.v);
      if (f === null) return [{ t: 'cmd', v: k.v }];
      return [{ t: 'cmd', v: 'times' }, { t: 'num', v: f, d: 0 }];
    });
  }
  // an angle as a result: the value stays in degrees
  const n = toks.length;
  const degrees = n >= 3 && toks[n - 1].t === 'cmd' && toks[n - 1].v === 'circ' && toks[n - 2].t === 'ch' && toks[n - 2].v === '^' && toks.slice(0, n - 2).every((k) => k.t === 'num' || (k.t === 'ch' && k.v === '-'));
  const body = degrees ? toks.slice(0, n - 2) : toks;
  try {
    const v = evaluate(body, () => 0);
    let tol = 0;
    body.forEach((k, j) => {
      if (k.t !== 'num' || k.d === 0) return;
      const a = evaluate(body, (q) => (q === j ? k.d : 0));
      const b = evaluate(body, (q) => (q === j ? -k.d : 0));
      const dev = Math.max(Math.abs(a - v), Math.abs(b - v));
      tol += Number.isFinite(dev) ? dev : Math.abs(v);
    });
    return { tex: tex.trim(), value: v, tol, unit: degrees ? '°' : unit };
  } catch {
    return none;
  }
}

/** Splits at a separator that stands outside of braces and parentheses. */
function splitTop(tex: string, sep: RegExp): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i];
    if (c === '\\' && /[{}]/.test(tex[i + 1] ?? '')) {
      i++;
      continue;
    }
    if ('{(['.includes(c)) depth++;
    else if ('})]'.includes(c)) depth--;
    if (depth > 0) continue;
    const m = sep.exec(tex.slice(i));
    if (m && m.index === 0) {
      out.push(tex.slice(from, i));
      i += m[0].length - 1;
      from = i + 1;
    }
  }
  out.push(tex.slice(from));
  return out;
}

/** The equations of a worked step, each as the list of the parts between its equals signs. */
export function equations(tex: string): Part[][] {
  return splitTop(tex, /^(\\\\(?:\[[^\]]*\])?|\\qquad|\\quad|\\implies|\\Rightarrow|\\to(?![a-z])|\\;\s*\\text\{(?:and|or)\}|,\s*\\;|;\s*\\;|,\s)/).map((eq) => splitTop(eq, /^(=|\\approx)/).map(readPart));
}
