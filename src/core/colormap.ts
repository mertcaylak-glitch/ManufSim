import type { Material, MetalPalette } from '../materials/materials';

/**
 * Physical & scientific colour utilities:
 * 1. Authentic alloy metallic shaders (room-temperature aluminum, copper, yellow/red brass, carbon steel, stainless, titanium, cast iron,
 *    plus incandescent blackbody glow for hot working above the 525°C Draper point).
 * 2. Optional strain-contour colormap for quantitative ε overlay.
 */

const STRAIN_STOPS: [number, [number, number, number]][] = [
  [0.0, [43, 92, 158]],
  [0.28, [63, 160, 168]],
  [0.52, [143, 188, 92]],
  [0.76, [228, 176, 62]],
  [1.0, [196, 62, 48]],
];

export const STRAIN_SCALE_MAX = 5;

function sample(stops: typeof STRAIN_STOPS, t: number): string {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i];
    const [t0, c0] = stops[i - 1];
    if (x <= t1) {
      const u = (x - t0) / (t1 - t0);
      const c = c0.map((v, k) => Math.round(v + (c1[k] - v) * u));
      return `rgb(${c[0]} ${c[1]} ${c[2]})`;
    }
  }
  const c = stops[stops.length - 1][1];
  return `rgb(${c[0]} ${c[1]} ${c[2]})`;
}

/** Full scale of the strain legend for a process that reaches `eps` (keeps the colours readable for small strains). */
export function strainScale(eps: number): number {
  return [0.1, 0.2, 0.5, 1, 2, 5].find((m) => eps <= m * 1.001) ?? 10;
}

export function strainColor(eps: number, max = STRAIN_SCALE_MAX): string {
  return sample(STRAIN_STOPS, eps / max);
}

/**
 * Returns the physically accurate visual palette for a material in either cold/warm or hot working.
 * Note: Aluminum hot working (350–480°C) is below the ~525°C Draper incandescence point and stays matte silver,
 * whereas steels (950–1200°C), stainless/titanium, and copper/brass (650–850°C) emit visible blackbody thermal radiation.
 */
export function getMetalPalette(material: Material, isHot = false): MetalPalette {
  if (!isHot) return material.palette;
  if (material.Tm < 750) {
    // Aluminum alloys at hot-working temperature (400-480°C): warm matte silver (no red glow)
    return {
      base: '#c7ced6',
      highlight: '#e6ebf0',
      shadow: '#8e98a4',
      machined: '#d8dfe6',
      chip: '#cfd6de',
    };
  }
  if (material.Tm < 1120) {
    // Copper & brass hot working (650-800°C): dull red-orange incandescent glow
    return {
      base: '#c94a1e',
      highlight: '#f0783c',
      shadow: '#87290d',
      machined: '#e35f26',
      chip: '#f59e0b',
    };
  }
  // Steels, stainless & titanium hot working (950-1200°C): bright forging cherry-orange to yellow-orange glow
  return {
    base: '#e8590c',
    highlight: '#ffa94d',
    shadow: '#9c2b13',
    machined: '#f76707',
    chip: '#ffd43b',
  };
}

/** Banded CAE-style legend (n equal bands). */
export function strainBandsCss(n = 10): string {
  return `linear-gradient(to right, ${Array.from({ length: n }, (_, i) => `${strainColor(((i + 0.5) / n) * STRAIN_SCALE_MAX)} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(', ')})`;
}

const hexRgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const lifted = new WeakMap<MetalPalette, MetalPalette>();

/**
 * Palette for section drawings: dark alloys (steel, cast iron) are mixed with white so that outlines, centre lines and
 * the material grid stay readable on the part. The order of the alloys and the hue are kept; light alloys are unchanged.
 */
export function drawingPalette(pal: MetalPalette): MetalPalette {
  if (!/^#[0-9a-f]{6}$/i.test(pal.base)) return pal;
  const hit = lifted.get(pal);
  if (hit) return hit;
  const [r, g, b] = hexRgb(pal.base);
  const L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const t = Math.max(0, (0.56 + 0.24 * L - L) / (1 - L));
  const mix = (h: string) => (/^#[0-9a-f]{6}$/i.test(h) ? `#${hexRgb(h).map((c) => Math.round(c + (255 - c) * t).toString(16).padStart(2, '0')).join('')}` : h);
  const out: MetalPalette = { ...pal, base: mix(pal.base), machined: mix(pal.machined), highlight: mix(pal.highlight) };
  lifted.set(pal, out);
  return out;
}
