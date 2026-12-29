/**
 * How the 3D views look: soft studio light with reflections, shadows on the ground, real metal, sand and glowing melt.
 * The colours keep their meaning from the 2D drawings (stock grey or its own metal colour, tooling blue, melt orange).
 */
import * as THREE from 'three';
import { drawingPalette, getMetalPalette } from '../../core/colormap';
import type { SolidRole, SolidScene, Vec3 } from '../../core/solid3d';
import { patch } from '../../film/shading';
import type { Material } from '../../materials/materials';

/** `light`: shines by itself, no shading. */
type Kind = 'metal' | 'plain' | 'grain' | 'glow' | 'light';
/** `heat`: 1 = melt with darker skin floating on it, below = evenly glowing solid. */
interface Look { color: string; metal: number; rough: number; kind: Kind; opacity?: number; heat?: number }

/** Colour, metalness and roughness of a role on the dark or the light page. */
function lookOf(role: SolidRole, mat: Material, colors: boolean, dark: boolean): Look {
  const polymer = Boolean(mat.polymer) || /Composites|Thermoplastics|Thermosets/.test(mat.group);
  const pal = drawingPalette(getMetalPalette(mat, false));
  const pick = (d: string, l: string) => (dark ? d : l);
  if (colors) return { color: '#ffffff', metal: 0.1, rough: 0.42, kind: 'plain' }; // strain field: true colours
  switch (role) {
    case 'work': return { color: pal.base, metal: polymer ? 0 : 0.72, rough: polymer ? 0.46 : 0.36, kind: polymer ? 'plain' : 'metal' };
    case 'chip': return { color: pal.chip, metal: 0.65, rough: 0.3, kind: 'metal' };
    case 'fresh': return { color: pal.machined, metal: 0.85, rough: 0.24, kind: 'metal' };
    case 'insert': return { color: pick('#e0b64f', '#cf9f2e'), metal: 0.7, rough: 0.32, kind: 'metal' };
    case 'hot': return { color: '#7a3014', metal: 0.1, rough: 0.7, kind: 'glow', heat: 0.42 };
    case 'mush': return { color: '#5a2208', metal: 0.1, rough: 0.75, kind: 'glow', heat: 0.55 };
    case 'melt': return { color: '#8a5228', metal: 0.9, rough: 0.3, kind: 'glow', heat: 1 };
    case 'sand': return { color: pick('#9c8258', '#d8c299'), metal: 0, rough: 1, kind: 'grain' };
    case 'ceramic': return { color: pick('#a3968a', '#cfc2b2'), metal: 0, rough: 0.8, kind: 'grain' };
    case 'rubber': return { color: pick('#3a4656', '#4b5563'), metal: 0, rough: 0.85, kind: 'plain' };
    case 'diamond': return { color: pick('#bae6fd', '#7dd3fc'), metal: 0.1, rough: 0.08, kind: 'plain', opacity: 0.82 };
    case 'die': return { color: pick('#54749f', '#8ba4c8'), metal: 0.62, rough: 0.44, kind: 'metal' };
    case 'die2': return { color: pick('#435f88', '#7089b0'), metal: 0.62, rough: 0.46, kind: 'metal' };
    case 'tool':
    case 'mandrel': return { color: pick('#86a0c8', '#7a95c2'), metal: 0.72, rough: 0.32, kind: 'metal' };
    case 'ram': return { color: pick('#6f88b0', '#aabbd6'), metal: 0.68, rough: 0.38, kind: 'metal' };
    case 'fluid': return { color: pick('#3c8ab8', '#7ac0e4'), metal: 0, rough: 0.08, kind: 'plain', opacity: 0.34 };
    case 'ghost': return { color: pick('#93c5fd', '#2563eb'), metal: 0, rough: 0.5, kind: 'plain', opacity: 0.22 };
    case 'wheel': return { color: pick('#8a7868', '#b3a08f'), metal: 0, rough: 0.95, kind: 'grain' };
    case 'grit': return { color: pick('#6b4a3c', '#7b5443'), metal: 0, rough: 0.6, kind: 'plain' };
    case 'copper': return { color: pick('#b9774f', '#c98760'), metal: 0.8, rough: 0.3, kind: 'metal' };
    case 'brass': return { color: pick('#b1954f', '#cdb06a'), metal: 0.75, rough: 0.32, kind: 'metal' };
    case 'polymelt': return { color: pick('#d98f4a', '#e7a25c'), metal: 0, rough: 0.2, kind: 'plain' };
    case 'clear': return { color: pick('#9cc9d6', '#a9d3de'), metal: 0, rough: 0.12, kind: 'plain', opacity: 0.5 };
    case 'resin': return { color: pick('#c9a558', '#e0c07c'), metal: 0, rough: 0.28, kind: 'plain' };
    case 'fiber': return { color: pick('#e6e9ee', '#f2f3f0'), metal: 0, rough: 0.55, kind: 'plain' };
    case 'foam': return { color: pick('#d7dce4', '#f1f3f6'), metal: 0, rough: 0.95, kind: 'grain' };
    case 'glass': return { color: pick('#bcd9e6', '#c4deec'), metal: 0, rough: 0.05, kind: 'plain', opacity: 0.38 };
    case 'powder': return { color: pick('#8d99ab', '#c3cad3'), metal: 0.1, rough: 0.95, kind: 'grain' };
    case 'laser': return { color: '#e0342a', metal: 0, rough: 1, kind: 'light', opacity: 0.62 };
    case 'uv': return { color: '#8a63e0', metal: 0, rough: 1, kind: 'light', opacity: 0.4 };
    case 'ebeam': return { color: '#5b7cf0', metal: 0, rough: 1, kind: 'light', opacity: 0.6 };
    case 'spark': return { color: '#ff9a2e', metal: 0, rough: 1, kind: 'light' };
    case 'crack': return { color: '#a3122a', metal: 0, rough: 0.8, kind: 'plain' };
    default: return { color: pick('#65738c', '#7b89a1'), metal: 0.55, rough: 0.5, kind: 'metal' };
  }
}

/** Bodies one looks through: what lies behind them must stay visible. */
export const SEE_THROUGH: readonly SolidRole[] = ['fluid', 'ghost', 'clear', 'glass', 'laser', 'uv', 'ebeam'];

/** `inv` turns mm into noise cells and follows the size of the scene. */
export function roleMaterial(role: SolidRole, mat: Material, colors: boolean, dark: boolean, opacity: number | undefined, planes: THREE.Plane[] | undefined, inv: { value: number }, tint?: [SolidRole, number]): THREE.Material {
  let k = lookOf(role, mat, colors && (role === 'work' || role === 'hot'), dark);
  if (tint && !colors) {
    const [b, u] = [lookOf(tint[0], mat, false, dark), tint[1]];
    const mix = (x: number, y: number) => x + (y - x) * u;
    k = { ...k, color: `#${new THREE.Color(k.color).lerp(new THREE.Color(b.color), u).getHexString()}`, metal: mix(k.metal, b.metal), rough: mix(k.rough, b.rough), opacity: mix(k.opacity ?? 1, b.opacity ?? 1) };
  }
  const alpha = opacity ?? k.opacity ?? 1;
  const see = alpha < 0.75 && (SEE_THROUGH.includes(role) || k.kind === 'light');
  if (k.kind === 'light') return new THREE.MeshBasicMaterial({ color: k.color, transparent: alpha < 1, opacity: alpha, depthWrite: !see, clippingPlanes: planes, toneMapped: false });
  const m = new THREE.MeshStandardMaterial({
    color: k.color, metalness: k.metal, roughness: k.rough, vertexColors: colors && (role === 'work' || role === 'hot'),
    transparent: alpha < 1, opacity: alpha, depthWrite: !see, clipShadows: true, ...(planes && { clippingPlanes: planes }),
  });
  if (k.kind === 'plain') return m;
  const surface = {
    metal: 'float n1 = fbm3(vOP * uInv * 1.7); float n2 = fbm3(vOP * uInv * vec3(26.0, 26.0, 5.0)); rough *= mix(0.86, 1.2, n1) * mix(0.93, 1.08, n2); diffuseColor.rgb *= mix(0.93, 1.05, n1);',
    grain: 'float g1 = fbm3(vOP * uInv * 2.2); float g2 = fn3(vOP * uInv * 30.0); float g3 = fn3(vOP * uInv * 62.0); diffuseColor.rgb *= mix(0.86, 1.1, g1) * mix(0.9, 1.08, g2 * 0.5 + g3 * 0.5);',
    glow: `float o1 = fbm3(vOP * uInv * 2.4); float o2 = fn3(vOP * uInv * 9.0); float h = ${k.heat === 1 ? 'clamp(0.96 - 0.42 * smoothstep(0.34, 0.74, o1) - 0.2 * o2, 0.0, 1.0)' : '0.42 - 0.24 * smoothstep(0.35, 0.70, o1) - 0.05 * o2'}; glowing += mix(vec3(0.95, 0.24, 0.015), vec3(1.25, 0.70, 0.13), h) * ${(k.heat ?? 1).toFixed(2)}${k.heat === 1 ? ' * (0.74 + 0.34 * clamp(on.y, 0.0, 1.0) - 0.14 * on.x * step(0.05, on.y))' : ''};`,
  }[k.kind];
  const bend = k.kind === 'grain'
    ? 'bent = normalize(on + (vec3(fn3(vOP * uInv * 30.0), fn3(vOP * uInv * 30.0 + 7.0), fn3(vOP * uInv * 30.0 + 13.0)) - 0.5) * 0.3 + (vec3(fn3(vOP * uInv * 62.0), fn3(vOP * uInv * 62.0 + 7.0), fn3(vOP * uInv * 62.0 + 13.0)) - 0.5) * 0.25);'
    : '';
  return patch(m, { key: `view-${k.kind}-${k.heat ?? 0}`, uniforms: { uInv: inv }, surface, bend });
}

/** Room with soft boxes, only seen as a reflection. */
function studioRoom(dark: boolean): THREE.Scene {
  const s = new THREE.Scene();
  const wall = new THREE.MeshBasicMaterial({ color: dark ? '#59626f' : '#b4bcc8', side: THREE.BackSide });
  s.add(new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), wall));
  const lamp = (w: number, h: number, at: [number, number, number], power: number, tint = '#ffffff') => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  lamp(9, 6, [1, 5.8, 1], 7);
  lamp(3, 8, [9.4, 1.5, 3], 9, '#fff3e2');
  lamp(2.2, 7, [-9.4, 1, 1], 5, '#dce9ff');
  lamp(12, 5, [1, 3, 9.4], dark ? 1.5 : 1.8);
  lamp(8, 2, [-2, 2, -9.4], 5, '#dce9ff');
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ color: dark ? '#2c323b' : '#8d96a3' }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -5.9;
  s.add(floor);
  return s;
}

const HOT: readonly SolidRole[] = ['melt', 'hot', 'mush'];

/** Light, reflections and ground of a view. The background is the style of the page behind the canvas (transparent picture). */
export class ViewStudio {
  readonly inv = { value: 0.05 };
  private readonly key = new THREE.DirectionalLight('#fff6ea', 2.3);
  private readonly rim = new THREE.DirectionalLight('#cfe0ff', 1.1);
  private readonly glow = new THREE.PointLight('#ff7a2a', 0, 0, 2);
  private readonly ground: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  private env?: THREE.WebGLRenderTarget;
  private size = 1;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping; // keeps the hue of stock and tooling apart
    renderer.toneMappingExposure = 1;
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.radius = 5;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.4 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    scene.add(this.key, this.key.target, this.rim, this.rim.target, this.glow, this.ground);
  }

  theme(dark: boolean) {
    this.env?.dispose();
    const pm = new THREE.PMREMGenerator(this.renderer);
    const room = studioRoom(dark);
    this.env = pm.fromScene(room, 0.035);
    pm.dispose();
    room.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = dark ? 0.74 : 0.8;
    this.key.intensity = dark ? 2.3 : 2.5;
    this.ground.material.opacity = dark ? 0.5 : 0.2;
  }

  /** Fits light, shadow and ground to the whole animation. */
  frame(points: readonly Vec3[]) {
    const box = new THREE.Box3().setFromPoints(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const R = Math.max(1e-3, box.getSize(new THREE.Vector3()).length() / 2);
    this.size = R;
    this.inv.value = 6 / R;
    this.key.position.set(0.42, 0.86, 0.5).normalize().multiplyScalar(R * 2.6).add(c);
    this.key.target.position.copy(c);
    const s = this.key.shadow;
    Object.assign(s.camera, { left: -R * 1.25, right: R * 1.25, top: R * 1.25, bottom: -R * 1.25, near: R * 0.8, far: R * 6 });
    s.camera.updateProjectionMatrix();
    s.bias = -0.0008;
    s.normalBias = R * 0.004;
    this.rim.position.set(-0.7, 0.35, -0.75).multiplyScalar(R * 3).add(c);
    this.rim.target.position.copy(c);
    this.ground.position.set(c.x, box.min.y - R * 0.06, c.z);
    this.ground.scale.setScalar(R * 9);
  }

  /** The melt lights its surroundings. */
  heat(scene: SolidScene) {
    let [n, x, y, z] = [0, 0, 0, 0];
    for (const p of scene.parts) {
      if (!HOT.includes(p.role) || p.mesh.colors || p.opacity === 0 || !p.mesh.indices.length) continue;
      const q = p.mesh.positions;
      for (let i = 0; i < q.length; i += 3 * Math.max(1, Math.floor(q.length / 600))) { x += q[i]; y += q[i + 1]; z += q[i + 2]; n++; }
    }
    this.glow.intensity = n ? this.size * this.size * 0.05 : 0;
    if (n) this.glow.position.set(x / n, y / n + this.size * 0.12, z / n + this.size * 0.75);
  }

  dispose() {
    this.env?.dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.key.shadow.dispose();
  }
}
