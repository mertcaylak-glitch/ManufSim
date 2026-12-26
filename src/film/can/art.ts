/** Print of the can: an invented cola, drawn on a canvas. The picture covers the whole wall: once around, bottom to top. */
import * as THREE from 'three';
import { heightOf, H_TRIM } from './shape';
import type { Kit } from '../kit/set';
import type { MatOpts } from '../studio';
import type { Uniforms } from '../shading';
import { rng } from '../fx';

/** Colors in the order of the ink rollers; bare places stay metal. */
export const INKS = ['#c4122a', '#20090c', '#fff6e8'] as const;

/** The print with the first `inks` colors. */
export function artwork(inks: number, w = 2048): THREE.CanvasTexture {
  const h = Math.round(w * 0.5625);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const s = w / 2048;
  g.scale(s, s);
  const H = 1152;
  if (inks > 0) {
    const red = g.createLinearGradient(0, 0, 0, H);
    red.addColorStop(0, '#d3152f'); red.addColorStop(0.55, '#b80f26'); red.addColorStop(1, '#7c0717');
    g.fillStyle = red;
    g.fillRect(0, 26, 2048, H - 70);
    // rising bubbles: bare metal shines through
    const r = rng(12);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 150; i++) {
      const [x, y] = [r() * 2048, 120 + (H - 260) * r() ** 0.75];
      const q = 4 + 26 * r() ** 3;
      g.globalAlpha = 0.3 + 0.5 * r();
      for (const dx of [-2048, 0, 2048]) { g.beginPath(); g.arc(x + dx, y, q, 0, Math.PI * 2); g.fill(); }
    }
    g.globalAlpha = 1;
    g.fillRect(0, 74, 2048, 9);
    g.fillRect(0, H - 214, 2048, 9);
    g.globalCompositeOperation = 'source-over';
  }
  if (inks > 1) {
    g.fillStyle = INKS[1];
    g.fillRect(0, H - 200, 2048, 128);
    // shadow of the letters
    letters(g, H, 9, INKS[1]);
  }
  if (inks > 2) {
    letters(g, H, 0, INKS[2]);
    g.fillStyle = INKS[2];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const x of [512, 1536]) {
      g.font = '700 58px "Helvetica Neue", Arial, sans-serif';
      g.fillText('330 ml', x + 250, H - 136);
      g.font = '500 40px "Helvetica Neue", Arial, sans-serif';
      g.fillText('SPARKLING DRINK', x - 180, H - 136);
    }
    // small print and bar code on the side
    const x0 = 24;
    g.fillRect(x0, 300, 190, 380);
    g.fillStyle = INKS[1];
    const r = rng(4);
    for (let y = 318; y < 560;) { const k = 3 + Math.floor(r() * 4) * 3; g.fillRect(x0 + 18, y, 154, k); y += k + 3 + Math.floor(r() * 3) * 3; }
    for (let i = 0; i < 7; i++) g.fillRect(x0 + 18, 580 + i * 13, 154 * (0.6 + 0.4 * r()), 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}
/** The word, written from bottom to top, on both sides of the can. */
function letters(g: CanvasRenderingContext2D, H: number, shift: number, color: string) {
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'italic 900 372px "Helvetica Neue", "Arial Black", Arial, sans-serif';
  for (const x of [512, 1536]) {
    g.save();
    g.translate(x + shift, H / 2 - 62 + shift);
    g.rotate(-Math.PI / 2);
    g.fillText('COLA', 0, 0, 780);
    g.restore();
  }
}

export type CanUniforms = Uniforms & Record<'uInk' | 'uStart' | 'uGloss' | 'uCoat', { value: number }>;
/** Height on the straight can (mm) for the shader: the print sticks to the metal while the neck is formed. */
export const byHeight = (q: { v: number }) => heightOf(q.v);

let shared: { of: unknown; art: THREE.CanvasTexture } | undefined;
export function fullArt(kit: Kit): THREE.CanvasTexture {
  if (shared?.of !== kit.studio) shared = { of: kit.studio, art: kit.studio.keep(artwork(3)) };
  return shared.art;
}

/**
 * Metal, print and lacquer of a can. uInk: part of the turn that is printed, beginning at the angle uStart; uGloss: varnish;
 * uCoat: height (mm) up to which the inside is lacquered. Needs `aS` = angle and height (inside negative).
 */
export function canSkin(kit: Kit, key: string, u: Partial<Record<'uInk' | 'uStart' | 'uGloss' | 'uCoat', number>> = {}, o: MatOpts = {}): { mat: THREE.MeshStandardMaterial; u: CanUniforms } {
  const uniforms: CanUniforms = { uInk: { value: u.uInk ?? 1 }, uStart: { value: u.uStart ?? 0 }, uGloss: { value: u.uGloss ?? 1 }, uCoat: { value: u.uCoat ?? 200 } };
  const mat = kit.studio.steel('#d6d9de', {
    metal: 0.35, rough: 0.27, side: THREE.FrontSide, ...o, key: `can-${key}`,
    uniforms: { ...uniforms, uArt: { value: fullArt(kit) }, ...o.uniforms },
    vertexHead: `attribute vec2 aS; varying vec2 vS; ${o.vertexHead ?? ''}`, vertexMain: `vS = aS; ${o.vertexMain ?? ''}`, fragmentHead: `varying vec2 vS; ${o.fragmentHead ?? ''}`,
    after: `
      float streak = fn3(vec3(vS.x * 300.0, abs(vS.y) * 0.02, 5.0));
      rough = 1.0 + 0.22 * (streak - 0.5); shine = 1.0; diffuseColor.rgb = vec3(0.80, 0.815, 0.84);
      if (vS.y > 0.0) {
        vec4 ink = texture2D(uArt, vec2(1.0 - vS.x, vS.y / ${H_TRIM.toFixed(2)}));
        float on1 = smoothstep(0.004, 0.0, fract(vS.x - uStart) - uInk) * step(0.0005, uInk) * smoothstep(3.0, 3.6, vS.y);
        float k = ink.a * on1;
        diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb / max(ink.a, 0.02), k);
        shine = 1.0 - k * 0.82; rough *= mix(1.0, mix(1.7, 1.05, uGloss), k);
      } else {
        float lac = smoothstep(uCoat + 3.0, uCoat - 3.0, -vS.y + 4.0 * sin(vS.x * 6.2832 * 2.0 + uTime * 9.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.62, 0.33), 0.62 * lac); rough *= mix(1.15, 0.7, lac);
      }
      ${o.after ?? ''}`,
    bend: o.bend ?? '',
  });
  return { mat, u: uniforms };
}
