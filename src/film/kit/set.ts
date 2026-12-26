/**
 * Common parts of the product films: a set for every step with its own light, tools that can be cut open, aluminium, steel and
 * plastic, soft boxes that are seen in the metal. A film is a list of sets, of which exactly one is on the picture.
 */
import * as THREE from 'three';
import type { V3 } from '../elbow';
import { flat } from '../geo';
import type { Puffs, Sparks } from '../fx';
import type { MatOpts, Studio } from '../studio';
import { dipAt, lin, shotAt, shotCam, type Shot } from '../timing';
import type { Chapter, Film, FilmActor, FilmLabel } from '../types';
import type { P2 } from './path';
import { BACK, sections, turned, type Turn } from './solids';

export interface Rig {
  /** Middle and half width of what is lit. */
  at: V3; size: number;
  /** Direction from the subject to the main light. */
  dir?: V3;
  key?: number; rim?: number; fill?: number; env?: number; back?: number;
  /** Height of the shop floor; null = none. */
  floor?: number | null;
  exposure?: number; bloom?: number;
}
export interface FilmSet {
  /** Parts of the film in which this set is on the picture. */
  spans: readonly (readonly [from: number, to: number])[];
  root: THREE.Group;
  update(t: number): void;
  labels?(t: number): FilmLabel[];
  rig: Rig | ((t: number) => Rig);
}
export interface FilmPlan {
  id: string; title: string; duration: number; chapters: readonly Chapter[]; shots: readonly Shot[]; poster: number; warm: readonly number[];
}

export type Paint = 'die' | 'die2' | 'punch' | 'ring' | 'frame' | 'dark' | 'bright' | 'yellow' | 'blue' | 'red' | 'white' | 'rubber' | 'green' | 'carbide';
const PAINTS: Record<Paint, { color: string; face: string; o: MatOpts & { wear?: number; bump?: number } }> = {
  die: { color: '#5d7291', face: '#46689b', o: { metal: 0.75, rough: 0.42, wear: 0.16 } },
  die2: { color: '#4d5f7a', face: '#35537f', o: { metal: 0.75, rough: 0.46, wear: 0.16 } },
  punch: { color: '#b9bec6', face: '#69727f', o: { metal: 1, rough: 0.22, wear: 0.06 } },
  ring: { color: '#8f8a80', face: '#a98d5a', o: { metal: 0.9, rough: 0.28, wear: 0.15 } },
  carbide: { color: '#8c98a6', face: '#8fa3b8', o: { metal: 0.95, rough: 0.24, wear: 0.08 } },
  frame: { color: '#59616b', face: '#4a525c', o: { metal: 0.55, rough: 0.55, wear: 0.16 } },
  dark: { color: '#2b2e33', face: '#33373d', o: { metal: 0.6, rough: 0.55, wear: 0.16 } },
  bright: { color: '#cdd1d6', face: '#9aa4b1', o: { metal: 1, rough: 0.24, wear: 0.12 } },
  yellow: { color: '#d99a1c', face: '#b98416', o: { metal: 0.1, rough: 0.45, wear: 0.15 } },
  blue: { color: '#2d5f8f', face: '#2d5f8f', o: { metal: 0.15, rough: 0.42, wear: 0.12 } },
  red: { color: '#b3261e', face: '#b3261e', o: { metal: 0.1, rough: 0.4, wear: 0.25 } },
  white: { color: '#d9dde2', face: '#c4c9d0', o: { metal: 0.05, rough: 0.45, wear: 0.12 } },
  rubber: { color: '#1d1f22', face: '#26282c', o: { metal: 0, rough: 0.85, wear: 0.2, bump: 0.12 } },
  green: { color: '#3d7a5a', face: '#3d7a5a', o: { metal: 0.15, rough: 0.45, wear: 0.12 } },
};

/** Room with soft boxes that is only seen as a reflection in the metal. */
function softBoxes(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.BoxGeometry(24, 14, 24), new THREE.MeshBasicMaterial({ color: '#1b2027', side: THREE.BackSide })));
  const lamp = (w: number, h: number, at: V3, power: number, tint: string) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  lamp(10, 7, [1, 6.8, 0], 5, '#ffffff');
  lamp(3.2, 11, [-10.5, 1.5, 5], 9, '#fff4e6');
  lamp(2, 11, [10.8, 1, 4], 8, '#e2ecff');
  lamp(1.1, 10, [5.5, 1, 11], 5, '#ffffff');
  lamp(7, 5, [-3, 4, 11.4], 1.1, '#dfe8f5');
  lamp(9, 6, [3, 3, -11.5], 2.4, '#d5e3ff');
  lamp(24, 24, [0, -6.9, 0], 0.09, '#b8c4d4');
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(s, 0.02);
  pm.dispose();
  s.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
  return env;
}

export class Kit {
  readonly boxes: THREE.WebGLRenderTarget;
  private readonly paints = new Map<string, THREE.MeshStandardMaterial>();
  constructor(readonly studio: Studio) { this.boxes = studio.keep(softBoxes(studio.renderer)); }

  group(parent: THREE.Object3D = this.studio.scene): THREE.Group { const g = new THREE.Group(); parent.add(g); return g; }
  /** Painted or bare machine parts. */
  paint(p: Paint, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial {
    const id = `${p}${side}`;
    let m = this.paints.get(id);
    if (!m) this.paints.set(id, (m = this.studio.steel(PAINTS[p].color, { ...PAINTS[p].o, side, key: 'kit' })));
    return m;
  }
  /** Cut face of a tool, hatched like in a drawing. */
  face(p: Paint): THREE.MeshStandardMaterial {
    const id = `face-${p}`;
    let m = this.paints.get(id);
    if (!m) this.paints.set(id, (m = this.studio.steel(PAINTS[p].face, {
      metal: 0.05, rough: 0.72, wear: 0.1, bump: 0, side: THREE.DoubleSide, key: 'kit-face',
      after: 'float ht = (vOP.x + vOP.z + vOP.y * (step(0.5, abs(on.y)) > 0.5 ? 0.0 : 1.0)) * 5.0; float hd = abs(fract(ht) - 0.5); float hw = fwidth(ht); diffuseColor.rgb *= 1.0 - 0.26 * smoothstep(0.42 - hw, 0.42 + hw, hd) * (1.0 - smoothstep(0.25, 0.6, hw));',
    })));
    return m;
  }
  /** Cut face of the workpiece: warm, so that a thin sheet is found at once. */
  readonly cutFace = (() => { const all = new Map<string, THREE.MeshStandardMaterial>(); return (color = '#ff952a') => all.get(color) ?? all.set(color, this.studio.keep(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }))).get(color)!; })();
  /** Aluminium sheet with the fine lines of rolling or drawing. */
  alu(key = 'sheet', o: MatOpts & { wear?: number; bump?: number } = {}): THREE.MeshStandardMaterial {
    return this.studio.steel('#d3d7dc', { metal: 1, rough: 0.27, wear: 0.06, bump: 0.02, ...o, key: `alu-${key}` });
  }
  mesh(g: THREE.BufferGeometry, m: THREE.Material | Paint, parent: THREE.Object3D, o?: { cast?: boolean; receive?: boolean }): THREE.Mesh {
    return this.studio.mesh(g, typeof m === 'string' ? this.paint(m) : m, parent, o);
  }
  /** Tool turned about the y axis: whole, or cut along the plane z = 0 with hatched faces. */
  tool(line: readonly P2[], p: Paint, parent: THREE.Object3D, cut: boolean | Turn = false, o: Turn = {}): THREE.Group {
    const g = this.group(parent);
    const range = cut === true ? BACK : cut || {};
    this.mesh(turned(line, { ...o, ...range }), p, g);
    if (cut) this.mesh(sections(line, range), this.face(p), g, { cast: false });
    return g;
  }
  /** Moves sparks, spray or smoke into a set. */
  fx<T extends Sparks | Puffs>(root: THREE.Object3D, f: T): T { root.add(f.mesh); return f; }
}

const PI = Math.PI;

/** A film from its plan and its sets. */
export function makeFilm(plan: FilmPlan, build: (kit: Kit) => FilmSet[]): Film {
  const create = (studio: Studio): FilmActor => {
    const { scene, camera } = studio;
    const kit = new Kit(studio);
    scene.environment = kit.boxes.texture;
    scene.fog = new THREE.FogExp2('#090b0f', 0.012);
    const floor = studio.mesh(flat(90, 90, [0, 1, 0], [0, 0, 0]), studio.textured('floor', {
      scale: 0.08, tint: '#7f868f', rough: 0.62, bump: 0.5, key: 'hall', transparent: true, uniforms: { uFar: { value: 26 } },
      after: 'float far = length(vOP.xz); alpha = 1.0 - smoothstep(uFar * 0.42, uFar, far); diffuseColor.rgb *= 0.2 + 0.8 * exp(-far * far / (uFar * uFar * 0.22));',
    }), scene, { cast: false });
    floor.renderOrder = -1;
    const key = new THREE.SpotLight('#fff3e2', 1, 0, 0.42, 0.8, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 4;
    const rim = new THREE.SpotLight('#a9c8ff', 1, 0, 0.6, 0.9, 0);
    const fill = new THREE.DirectionalLight('#dbe6f5', 1);
    scene.add(key, key.target, rim, rim.target, fill, fill.target);
    const light = (r: Rig) => {
      const at = new THREE.Vector3(...r.at);
      const dir = new THREE.Vector3(...(r.dir ?? [-0.55, 1, 0.45])).normalize();
      const far = r.size * 3.4;
      key.position.copy(at).addScaledVector(dir, far);
      key.target.position.copy(at);
      key.angle = Math.atan(r.size / far) * 1.12;
      key.intensity = 3.1 * (r.key ?? 1);
      key.shadow.camera.near = far * 0.3;
      key.shadow.camera.far = far * 2.2;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = r.size * 0.0025;
      rim.position.copy(at).add(new THREE.Vector3(0.75, 0.55, -0.9).multiplyScalar(far * 0.8));
      rim.target.position.copy(at);
      rim.intensity = 2.2 * (r.rim ?? 1);
      fill.position.copy(at).add(new THREE.Vector3(0.35, 0.5, 1).multiplyScalar(far));
      fill.target.position.copy(at);
      fill.intensity = 0.5 * (r.fill ?? 1);
      scene.environmentIntensity = 0.75 * (r.env ?? 1);
      scene.backgroundIntensity = 0.1 * (r.back ?? 1);
      floor.visible = r.floor !== null;
      floor.position.set(r.at[0], r.floor ?? 0, r.at[2]);
      studio.grade.exposure = 1.14 * (r.exposure ?? 1);
      studio.grade.bloom = r.bloom ?? 0.1;
    };
    const sets = build(kit);
    const setAt = (t: number) => sets.find((s) => s.spans.some(([a, b]) => t >= a && t < b)) ?? sets[sets.length - 1];
    const update: FilmActor['update'] = (t, turn = { az: 0, el: 0, zoom: 1 }) => {
      studio.time.value = t;
      const now = setAt(t);
      for (const s of sets) s.root.visible = s === now;
      now.update(t);
      const rig = typeof now.rig === 'function' ? now.rig(t) : now.rig;
      light(rig);
      const c = shotCam(plan.shots[shotAt(plan.shots, t)], t);
      const az = (c.az * PI) / 180 + turn.az;
      const el = Math.max(-1.4, Math.min(1.5, (c.el * PI) / 180 + turn.el));
      const d = c.d / turn.zoom;
      const y = c.y + d * Math.sin(el);
      camera.fov = c.fov;
      camera.position.set(c.x + d * Math.sin(az) * Math.cos(el), rig.floor === null ? y : Math.max((rig.floor ?? 0) + 0.12, y), c.z + d * Math.cos(az) * Math.cos(el));
      camera.lookAt(c.x, c.y, c.z);
      camera.updateProjectionMatrix();
      studio.grade.fade = Math.max(dipAt(plan.shots, t), 1 - lin(t, 0, 0.6));
    };
    // names whose object has left the picture go with it
    const seen = new THREE.Vector3();
    const labels = (t: number) => (dipAt(plan.shots, t) > 0.5 ? [] : (setAt(t).labels?.(t) ?? [])).filter((l) => { seen.set(...l.at).project(camera); return Math.abs(seen.x) < 0.97 && Math.abs(seen.y) < 0.95 && seen.z < 1; });
    return { update, labels, dispose: () => {} };
  };
  return { ...plan, create };
}
export const label = (text: string, at: V3, side: 'l' | 'r'): FilmLabel => ({ text, at, side });
