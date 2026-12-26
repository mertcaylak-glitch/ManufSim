/** Parts that several sets of the bottle film need: clear plastic, neck with thread, bottle, water, cap, label. */
import * as THREE from 'three';
import { merge } from '../geo';
import { clear } from '../kit/clear';
import type { Kit } from '../kit/set';
import type { P2, Station } from '../kit/path';
import { facing, plate, Sheet, turned, type Turn } from '../kit/solids';
import { BOTTLE, INSIDE, neckOutline, OUTSIDE, PET, ROOM } from './shape';
import { U } from './script';

const PI = Math.PI;
export const mm = (pts: readonly P2[]): P2[] => pts.map(([r, y]) => [r * U, y * U] as const);

const HEAT = 'tone = mix(tone, vec3(1.0, 0.42, 0.10), uHeat); body = mix(body, 0.5, uHeat * uHeat); edge2 = mix(edge2, 0.8, uHeat); glowing += vec3(0.55, 0.16, 0.03) * uHeat * uHeat * 0.35;';
/** Clear PET; `uHeat` 0 = cold, 1 = melt. */
export const petMat = (kit: Kit, heat: { value: number } = { value: 0 }, key = 'pet') => clear(kit, key, { tint: [0.62, 0.8, 0.92], body: 0.07, edge: 0.62, uniforms: { uHeat: heat }, more: HEAT });
/** Cut face of the plastic. */
export const petCut = (kit: Kit, heat: { value: number } = { value: 0 }) => kit.studio.steel('#27a9d6', { metal: 0, rough: 0.5, wear: 0, bump: 0, side: THREE.DoubleSide, key: 'pet-cut', uniforms: { uHeat: heat }, after: 'rough = 1.0; diffuseColor.rgb = mix(mix(vec3(0.03, 0.42, 0.68), vec3(0.42, 0.44, 0.10), smoothstep(0.0, 0.5, uHeat)), vec3(0.86, 0.21, 0.02), smoothstep(0.35, 1.0, uHeat)); glowing += diffuseColor.rgb * mix(0.35, 0.22, uHeat);' });

/** Thread of the neck: a bead that winds around it. */
const bead = (from: number, to: number) => {
  const turns = 1.7;
  const n = 90;
  const pts = Array.from({ length: n + 1 }, (_, i) => { const u = i / n; const a = from + (to - from) * u; return new THREE.Vector3((PET.neck + 0.15) * U * Math.cos(a), (17.4 - (turns * 3.2 * (a - from)) / (2 * PI * turns)) * U, (PET.neck + 0.15) * U * Math.sin(a)); });
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.75 * U, 10);
  g.deleteAttribute('uv');
  return g;
};
const smoothNeck = (): P2[] => neckOutline().map(([r, y]) => [y > 9 && r > PET.neck ? PET.neck : r, y] as const);
/** Neck above the support ring. */
export function neckGeo(turn: Turn = {}): THREE.BufferGeometry {
  const { from = 0, to = 2 * PI } = turn;
  const body = turned(mm(smoothNeck()), { from, to, seg: Math.round((96 * (to - from)) / (2 * PI)) });
  return merge(to - from > 6 ? [body, bead(0, 1.7 * 2 * PI)] : [body, bead(from, to)]);
}
export const neckLine = () => mm(neckOutline());

/** Whole preform: neck and body. */
export const preformGeo = (): THREE.BufferGeometry => {
  const out = OUTSIDE.filter(([, y]) => y <= 0);
  const inside = INSIDE.filter(([, y]) => y <= 0);
  return merge([turned(mm([...out, ...[...inside].reverse()]), { seg: 48 }), neckGeo()]);
};
export function sheetOf(st: readonly Station[], turn?: { from: number; to: number }, thick = 1, seg = 96): Sheet {
  const s = new Sheet(st.length, seg, turn);
  s.set(st, { scale: U, thick });
  return s;
}
/** Water in the bottle up to a height (mm): body and surface. */
export function waterGeo(level: number, turn: Turn = {}): { body: THREE.BufferGeometry; top: THREE.BufferGeometry } {
  const line = ROOM.inner.filter((q) => q[1] < level).map(([r, y]) => [Math.max(0, r - 0.12), y + 0.05] as const);
  const last = line[line.length - 1];
  const g = turned(mm([...line, [last[0], level], [0, level]]), { ...turn, seg: 96 });
  const top = new THREE.CircleGeometry(last[0] * U, 72).rotateX(-PI / 2).translate(0, level * U, 0);
  top.deleteAttribute('uv');
  return { body: g, top };
}
export const waterMat = (kit: Kit, key = 'water') => clear(kit, key, { tint: [0.16, 0.42, 0.6], body: 0.13, edge: 0.72, rough: 0.05 });
export const surfaceMat = (kit: Kit) => clear(kit, 'water-top', {
  tint: [0.3, 0.6, 0.78], body: 0.2, edge: 0.5, rough: 0.05, side: THREE.DoubleSide,
  bend: 'bent = normalize(on + vec3(fn3(vec3(vOP.xz * 5.0, uTime * 1.6)) - 0.5, 0.0, fn3(vec3(vOP.zx * 5.0 + 7.0, uTime * 1.6)) - 0.5) * 0.12);',
});

/** Screw cap with ribs and the ring that breaks off. */
export function capGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const n = 240;
  for (let i = 0; i <= n; i++) { const a = (2 * PI * i) / n; const r = (14.7 + 0.32 * Math.cos(60 * a)) * U; if (i) s.lineTo(r * Math.cos(a), r * Math.sin(a)); else s.moveTo(r, 0); }
  const top = [[0, 23.2], [12.6, 23.2], [14.2, 22.4], [14.4, 21], [14.4, 20]] as const;
  return merge([plate(s, 6.2 * U, 20.6 * U, 0.35 * U, 1), turned(mm([[0, 20], ...top]), { seg: 96 }), turned(mm([[13, 3.4], [14.6, 3.4], [14.9, 3.9], [14.9, 5.3], [14.6, 5.8], [13, 5.8]]), { seg: 96 })]);
}
export const capMat = (kit: Kit) => kit.studio.steel('#1766b8', { metal: 0, rough: 0.38, wear: 0.04, bump: 0.01, key: 'cap', after: 'rough = 1.0;' });

/** Label: height of its edges (mm), radius. */
export const LABEL = { y0: -156, y1: -72, r: PET.R + 0.25 } as const;
let art: THREE.CanvasTexture | undefined;
/** Print of the label: an invented water. */
export function labelArt(kit: Kit): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 840;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, '#0d5fae'); sky.addColorStop(0.55, '#2f9bd8'); sky.addColorStop(1, '#bfe6f5');
  g.fillStyle = sky;
  g.fillRect(0, 0, c.width, c.height);
  for (let k = 0; k < 2; k++) {
    const x0 = k * 1024;
    g.save(); g.beginPath(); g.rect(x0, 0, 1024, c.height); g.clip();
    const hill = (h: number, amp: number, f: number, col: string, ph: number) => { g.fillStyle = col; g.beginPath(); g.moveTo(x0, c.height); for (let x = 0; x <= 1024; x += 8) { const u = (x / 1024) * 2 * PI; g.lineTo(x0 + x, h - amp * (0.6 * Math.abs(Math.sin(f * u * 0.5 + ph)) + 0.4 * Math.abs(Math.sin(f * u + ph * 2)))); } g.lineTo(x0 + 1024, c.height); g.fill(); };
    hill(690, 250, 3, '#e9f6fb', 0.6); hill(740, 170, 4, '#8fcbe8', 1.7); hill(800, 130, 5, '#1b77b9', 0.2);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffffff'; g.shadowColor = 'rgba(5,40,90,.45)'; g.shadowBlur = 14;
    g.font = '800 250px "Avenir Next", "Helvetica Neue", Arial, sans-serif';
    g.fillText('WATER', x0 + 512, 260);
    g.shadowBlur = 0;
    g.font = '600 58px "Avenir Next", "Helvetica Neue", Arial, sans-serif';
    g.fillText('SPRING · 500 ml', x0 + 512, 425);
    g.restore();
  }
  g.fillStyle = '#ffffff'; g.fillRect(1790, 540, 200, 180);
  g.fillStyle = '#10151a';
  for (let i = 0, x = 1806; x < 1974; i++) { const w = 3 + ((i * 7) % 5) * 2; g.fillRect(x, 556, w, 148); x += w + 3 + ((i * 5) % 3) * 3; }
  g.fillStyle = '#0a4f97'; g.fillRect(0, 0, c.width, 26); g.fillRect(0, c.height - 26, c.width, 26);
  art?.dispose();
  art = kit.studio.keep(new THREE.CanvasTexture(c));
  art.colorSpace = THREE.SRGBColorSpace;
  art.anisotropy = 8;
  art.wrapS = THREE.RepeatWrapping;
  return art;
}
/** Strip of the label from an angle on the bottle over `span`; u runs with the angle. */
export function labelGeo(from: number, span: number, u0 = 0, u1 = 1, seg = 96): THREE.BufferGeometry {
  const [pos, nor, uv, idx]: [number[], number[], number[], number[]] = [[], [], [], []];
  for (let j = 0; j <= seg; j++) {
    const a = from + (span * j) / seg;
    for (const [y, v] of [[LABEL.y0, 0], [LABEL.y1, 1]] as const) { pos.push(LABEL.r * U * Math.cos(a), y * U, LABEL.r * U * Math.sin(a)); nor.push(Math.cos(a), 0, Math.sin(a)); uv.push(u0 + ((u1 - u0) * j) / seg, v); }
    if (j) { const p = (j - 1) * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return facing(g);
}
/** Seen from outside an angle grows to the left: the print is laid the other way round. */
export const labelMat = (kit: Kit) => kit.studio.keep(new THREE.MeshStandardMaterial({ map: labelArt(kit), roughness: 0.34, metalness: 0, side: THREE.DoubleSide }));

/** Bottle, whole: wall and neck; optional water. */
export function wholeBottle(kit: Kit, parent: THREE.Object3D, o: { water?: number; mat?: THREE.Material } = {}): THREE.Group {
  const g = kit.group(parent);
  const pet = o.mat ?? petMat(kit);
  if (o.water !== undefined) {
    const { body, top } = waterGeo(o.water);
    kit.mesh(body, waterMat(kit), g, { cast: false }).renderOrder = 2;
    kit.mesh(top, surfaceMat(kit), g, { cast: false }).renderOrder = 3;
  }
  kit.mesh(sheetOf(BOTTLE, undefined, 1, 112).skin, pet, g, { cast: false }).renderOrder = 4;
  kit.mesh(neckGeo(), pet, g, { cast: false }).renderOrder = 4;
  return g;
}
