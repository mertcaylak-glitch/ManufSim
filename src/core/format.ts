/** Number & unit formatting shared by the UI and the KaTeX worked derivations. */

function trimZeros(s: string): string {
  if (!s.includes('.')) return s;
  return s.replace(/\.?0+$/, '');
}

/** Very large and very small numbers are written as mantissa and power of ten: [digits, exponent]. */
function powerForm(x: number, sig: number): [string, number] | null {
  const ax = Math.abs(x);
  if (x === 0 || !Number.isFinite(x) || (ax < 1e7 && ax >= 1e-3)) return null;
  const [m, e] = x.toExponential(sig - 1).split('e');
  return [trimZeros(m), Number(e)];
}

const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** Power of ten in plain text: 10⁻⁴. */
export const pow10 = (k: number) => `10${k < 0 ? '⁻' : ''}${String(Math.abs(k)).replace(/\d/g, (c) => SUPERSCRIPTS[Number(c)])}`;

/** Plain-text number with `sig` significant digits, e.g. 12.5 or 8×10⁻⁴. */
export function fmt(x: number, sig = 4): string {
  if (Number.isNaN(x)) return '—';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '-∞';
  if (x === 0) return '0';
  const p = powerForm(x, sig);
  if (p) return `${p[0]}×${pow10(p[1])}`;
  const s = x.toPrecision(sig);
  if (s.includes('e')) return String(Number(s));
  return trimZeros(s);
}

/** TeX number, e.g. 1.2\times10^{7}. */
export function texNum(x: number, sig = 4): string {
  if (Number.isNaN(x)) return '\\text{—}';
  if (!Number.isFinite(x)) return x > 0 ? '\\infty' : '-\\infty';
  const p = powerForm(x, sig);
  return p ? `${p[0]}\\times10^{${p[1]}}` : fmt(x, sig);
}

/**
 * Converts an engineering unit string (e.g. "mm^2", "cm³/s", "MJ/m^3", "%", "\\mu m", "°C", "W·s/mm³", "metric tons")
 * into KaTeX math-mode tokens. Words go inside \\text{...}; exponents, operators and TeX commands stay in math mode.
 */
export function texUnit(unit: string): string {
  const u = unit.trim();
  if (!u) return '';
  if (u === '%' || u === '\\%') return '\\,\\%';
  if (u === '°' || u === '^\\circ') return '^\\circ';
  if (u === '\\mu m' || u === 'μm') return '\\,\\mu\\text{m}';
  const norm = u
    .replace(/°/g, '^\\circ ')
    .replace(/μ/g, '\\mu ')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁻¹/g, '^{-1}')
    .replace(/⁻²/g, '^{-2}')
    .replace(/·/g, '\\cdot ');
  // TeX commands are kept as they are; runs of words (with inner spaces) become \\text{...}.
  const out = norm.replace(/(\\[a-zA-Z]+\s?)|([A-Za-z]+(?:\s+[A-Za-z]+)*)/g, (m, cmd: string | undefined, word: string | undefined) =>
    cmd ? m : `\\text{${word}}`,
  );
  return `\\,${out}`;
}

/** TeX quantity with unit: 12.5\,\text{MPa}, 314.2\,\text{mm}^2, 90^\circ. */
export function texQ(x: number, unit: string, sig = 4): string {
  return unit ? `${texNum(x, sig)}${texUnit(unit)}` : texNum(x, sig);
}

export interface Scaled {
  value: number;
  unit: string;
}

/** N -> N / kN / MN */
export function scaleForce(N: number): Scaled {
  const a = Math.abs(N);
  if (a >= 1e6) return { value: N / 1e6, unit: 'MN' };
  if (a >= 1e3) return { value: N / 1e3, unit: 'kN' };
  return { value: N, unit: 'N' };
}

/** W -> W / kW / MW */
export function scalePower(W: number): Scaled {
  const a = Math.abs(W);
  if (a >= 1e6) return { value: W / 1e6, unit: 'MW' };
  if (a >= 1e3) return { value: W / 1e3, unit: 'kW' };
  return { value: W, unit: 'W' };
}

/** J -> J / kJ / MJ */
export function scaleEnergy(J: number): Scaled {
  const a = Math.abs(J);
  if (a >= 1e6) return { value: J / 1e6, unit: 'MJ' };
  if (a >= 1e3) return { value: J / 1e3, unit: 'kJ' };
  return { value: J, unit: 'J' };
}

/** N·mm -> N·m / kN·m */
export function scaleTorque(Nmm: number): Scaled {
  const Nm = Nmm / 1000;
  if (Math.abs(Nm) >= 1e3) return { value: Nm / 1e3, unit: 'kN·m' };
  return { value: Nm, unit: 'N·m' };
}

export function fmtScaled(s: Scaled, sig = 4): string {
  return `${fmt(s.value, sig)} ${s.unit}`;
}

export function texScaled(s: Scaled, sig = 4): string {
  return texQ(s.value, s.unit, sig);
}
