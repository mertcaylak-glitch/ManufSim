/** Sparks, falling grains, smoke, flames: every particle is a pure function of the film time, so that frames can be reached directly. */
import * as THREE from 'three';
import type { Uniforms } from './shading';
import type { Studio } from './studio';

/** Deterministic pseudo random numbers. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quads(n: number, seed: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const r = rng(seed);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n * 4 }, r)), 4));
  g.instanceCount = n;
  return g;
}

const BIRTH = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime; uniform vec2 uWindow; uniform float uLife;
varying vec2 vQ; varying float vAge; varying vec4 vS;
/** Age of the particle, or −1; vS holds new random numbers for every birth. */
float birth() {
  float period = uLife * 1.02;
  float k = floor((uTime - uWindow.x - aSeed.x * period) / period);
  float tb = uWindow.x + (aSeed.x + k) * period;
  vS = fract(aSeed.yzwx * vec4(1.0, 1.0, 1.0, 7.31) + k * vec4(0.371, 0.713, 0.137, 0.531));
  float life = uLife * mix(0.35, 1.0, vS.w);
  float age = uTime - tb;
  vAge = age / life;
  return (k < 0.0 || tb > uWindow.y || age > life) ? -1.0 : age;
}
`;

type V = [number, number, number];
export interface SparkOpts {
  n: number; at: V; dir: V;
  /** Opening of the cone (0 = straight), speed range in dm/s, gravity, life in s, half width and time length of the streak. */
  spread: number; speed: [number, number]; g?: number; life: number; width: number; streak: number;
  /** Size of the source. */
  jitter?: V;
  window: [number, number];
  floor?: number;
  /** Set for grains (sand): colour instead of glow. */
  grain?: THREE.ColorRepresentation;
  bright?: number;
  drag?: number;
}

export class Sparks {
  readonly mesh: THREE.Mesh;
  readonly u: Record<string, { value: unknown }>;
  constructor(studio: Studio, o: SparkOpts, seed = 7) {
    this.u = {
      uTime: studio.time, uWindow: { value: new THREE.Vector2(...o.window) }, uLife: { value: o.life },
      uO: { value: new THREE.Vector3(...o.at) }, uDir: { value: new THREE.Vector3(...o.dir).normalize() }, uJit: { value: new THREE.Vector3(...(o.jitter ?? [0, 0, 0])) },
      uSpread: { value: o.spread }, uSpeed: { value: new THREE.Vector2(...o.speed) }, uG: { value: o.g ?? 45 }, uDrag: { value: o.drag ?? 1.2 },
      uSize: { value: new THREE.Vector2(o.width, o.streak) }, uFloor: { value: o.floor ?? -99 }, uCol: { value: new THREE.Color(o.grain ?? '#ffffff') }, uBright: { value: o.bright ?? 1 },
    };
    const m = studio.keep(new THREE.ShaderMaterial({
      uniforms: this.u as THREE.ShaderMaterial['uniforms'],
      transparent: true,
      depthWrite: Boolean(o.grain),
      blending: o.grain ? THREE.NormalBlending : THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `${BIRTH}
        uniform vec3 uO; uniform vec3 uDir; uniform vec3 uJit; uniform float uSpread; uniform vec2 uSpeed; uniform float uG; uniform float uDrag; uniform vec2 uSize; uniform float uFloor;
        void main() {
          vQ = position.xy;
          float a = birth();
          if (a < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float th = vS.x * 6.28318; float z = vS.y * 2.0 - 1.0; float q = sqrt(1.0 - z * z);
          vec3 v = normalize(uDir + uSpread * vec3(q * cos(th), z, q * sin(th))) * mix(uSpeed.x, uSpeed.y, vS.z * vS.z);
          float e = exp(-uDrag * a);
          vec3 p = uO + (fract(vS.wzx * 5.77) - 0.5) * 2.0 * uJit + v * (1.0 - e) / uDrag - vec3(0.0, 0.5 * uG * a * a, 0.0);
          vec3 vel = v * e - vec3(0.0, uG * a, 0.0);
          if (p.y < uFloor) { p.y = uFloor + min(0.25 * (uFloor - p.y), 0.4) * (1.0 - vAge); vel *= vec3(0.5, -0.2, 0.5); }
          vec4 a1 = viewMatrix * vec4(p, 1.0);
          vec4 a0 = viewMatrix * vec4(p - vel * uSize.y, 1.0);
          vec2 d = a1.xy - a0.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(0.0, 1.0);
          float w = uSize.x * mix(0.5, 1.2, vS.w);
          vec4 c = mix(a0, a1, vQ.y * 0.5 + 0.5);
          c.xy += d * vQ.y * w + vec2(-d.y, d.x) * vQ.x * w;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying float vAge; varying vec4 vS; uniform vec3 uCol; uniform float uBright;
        void main() {
          ${o.grain
    ? 'if (dot(vQ, vQ) > 1.0) discard; gl_FragColor = vec4(uCol * mix(0.55, 1.25, vS.z) * uBright, 1.0);'
    : `float f = max(0.0, 1.0 - vQ.x * vQ.x) * smoothstep(-1.0, 0.7, vQ.y) * (1.0 - smoothstep(0.55, 1.0, vAge));
          float h = 1.0 - vAge * 0.75;
          gl_FragColor = vec4(vec3(1.0, 0.62 * h, 0.24 * h * h) * 5.0 * uBright * f * h, 1.0);`}
        }`,
    }));
    this.mesh = new THREE.Mesh(quads(o.n, seed), m);
    this.mesh.frustumCulled = false;
    studio.scene.add(this.mesh);
  }
}

export interface PuffOpts {
  n: number; at: V; jitter?: V;
  kind: 'smoke' | 'flame';
  /** Rise speed in dm/s, sideways drift, half size at birth and at the end, life in s. */
  rise: number; drift?: V; size: [number, number]; life: number;
  window: [number, number];
  color?: THREE.ColorRepresentation;
  strength?: number;
}

export class Puffs {
  readonly mesh: THREE.Mesh;
  readonly u: Record<string, { value: unknown }>;
  constructor(studio: Studio, o: PuffOpts, seed = 11) {
    this.u = {
      uTime: studio.time, uWindow: { value: new THREE.Vector2(...o.window) }, uLife: { value: o.life },
      uO: { value: new THREE.Vector3(...o.at) }, uJit: { value: new THREE.Vector3(...(o.jitter ?? [0, 0, 0])) }, uRise: { value: o.rise }, uDrift: { value: new THREE.Vector3(...(o.drift ?? [0, 0, 0])) },
      uSize: { value: new THREE.Vector2(...o.size) }, uCol: { value: new THREE.Color(o.color ?? '#a9a49c') }, uStr: { value: o.strength ?? 1 },
    };
    const m = studio.keep(new THREE.ShaderMaterial({
      uniforms: this.u as THREE.ShaderMaterial['uniforms'],
      transparent: true, depthWrite: false,
      blending: o.kind === 'flame' ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: /* glsl */ `${BIRTH}
        uniform vec3 uO; uniform vec3 uJit; uniform float uRise; uniform vec3 uDrift; uniform vec2 uSize;
        void main() {
          vQ = position.xy;
          float a = birth();
          if (a < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec3 p = uO + (vS.xyz - 0.5) * 2.0 * uJit + uDrift * a + vec3(sin(a * 1.7 + vS.x * 6.3) * 0.12 * a, uRise * a * mix(0.7, 1.2, vS.z), cos(a * 1.3 + vS.y * 6.3) * 0.1 * a);
          float s = mix(uSize.x, uSize.y, ${o.kind === 'flame' ? 'vAge' : 'sqrt(vAge)'}) * mix(0.7, 1.25, vS.y);
          vec4 c = viewMatrix * vec4(p, 1.0);
          c.xy += vQ * s ${o.kind === 'flame' ? '* vec2(0.62, 1.35)' : ''};
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying float vAge; varying vec4 vS; uniform vec3 uCol; uniform float uStr; uniform float uTime;
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 x) { vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
        float fb(vec2 p) { return 0.5 * n2(p) + 0.27 * n2(p * 2.1 + 3.0) + 0.15 * n2(p * 4.3 + 9.0) + 0.08 * n2(p * 8.7); }
        void main() {
          float r = length(vQ);
          vec2 q = vQ * 1.6 + vS.xy * 40.0;
          ${o.kind === 'flame'
    ? `float n = fb(q * vec2(1.6, 0.9) - vec2(0.0, uTime * 3.2));
          float body = 1.0 - length(vec2(vQ.x * (1.25 + 0.7 * (vQ.y + 1.0)), vQ.y * 0.95 + 0.12));
          float f = smoothstep(0.0, 0.55, body + (n - 0.5) * 1.25) * smoothstep(0.0, 0.12, vAge) * (1.0 - vAge) * smoothstep(1.0, 0.7, r);
          gl_FragColor = vec4(mix(vec3(1.0, 0.26, 0.04), vec3(1.0, 0.72, 0.3), smoothstep(0.35, 0.95, f)) * uCol * f * uStr * 2.6, 1.0);`
    : `float n = fb(q - vec2(0.0, uTime * 0.25));
          float f = smoothstep(1.0, 0.15, r + (n - 0.45) * 0.9) * smoothstep(0.0, 0.18, vAge) * pow(1.0 - vAge, 1.4);
          gl_FragColor = vec4(uCol * mix(0.6, 1.15, n), clamp(f * uStr, 0.0, 1.0));`}
        }`,
    }));
    this.mesh = new THREE.Mesh(quads(o.n, seed), m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    studio.scene.add(this.mesh);
  }
}

/** Shaft of light in the dusty air: open cone with a soft edge. */
export function lightShaft(studio: Studio, from: V, to: V, r0: number, r1: number, color: THREE.ColorRepresentation): { mesh: THREE.Mesh; u: Uniforms } {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const L = a.distanceTo(b);
  const u: Uniforms = { uTime: studio.time, uCol: { value: new THREE.Color(color) }, uStr: { value: 0.1 } };
  const m = studio.keep(new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vL; void main() { vL = 0.5 - position.y / ' + L.toFixed(3) + '; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vL; uniform vec3 uCol; uniform float uStr; uniform float uTime;
      void main() {
        float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.6) * smoothstep(0.0, 0.18, vL) * (1.0 - smoothstep(0.35, 0.98, vL));
        f *= 0.8 + 0.2 * sin(vP.x * 1.3 + vP.y * 0.9 + uTime * 0.12) * sin(vP.z * 1.1 - uTime * 0.09);
        gl_FragColor = vec4(uCol * uStr * f, 1.0);
      }`,
  }));
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, L, 48, 1, true), m);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.clone().sub(b).normalize());
  mesh.renderOrder = 6;
  studio.scene.add(mesh);
  return { mesh, u };
}
