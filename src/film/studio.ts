/**
 * The film studio: renderer, foundry light, photo textures, glowing metal, bloom and colour grading. A film is a set of
 * objects in `studio.scene` that a pure function of the time puts into place, so that every frame can be reached directly.
 */
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import foundryUrl from './assets/foundry.hdr?url';
import floorArm from './assets/floor-arm.jpg';
import floorColor from './assets/floor-color.jpg';
import floorNormal from './assets/floor-normal.jpg';
import sandArm from './assets/sand-arm.jpg';
import sandColor from './assets/sand-color.jpg';
import sandNormal from './assets/sand-normal.jpg';
import woodColor from './assets/wood-color.jpg';
import woodNormal from './assets/wood-normal.jpg';
import { ELBOW_GLSL } from './elbow';
import { GLOW_GLSL, patch, type Uniforms } from './shading';

export type Surface = 'sand' | 'floor' | 'wood';
interface TexSet { color: THREE.Texture; normal: THREE.Texture; arm?: THREE.Texture }

export interface StudioAssets { env: THREE.Texture; tex: Record<Surface, TexSet> }

/** Loads the textures once; they are shared by all films. */
let loading: Promise<StudioAssets> | undefined;
export function loadAssets(): Promise<StudioAssets> {
  loading ??= (async () => {
    const tl = new THREE.TextureLoader();
    const one = async (url: string, srgb: boolean) => {
      const t = await tl.loadAsync(url);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const [env, sc, sn, sa, fc, fn, fa, wc, wn] = await Promise.all([
      new HDRLoader().loadAsync(foundryUrl),
      one(sandColor, true), one(sandNormal, false), one(sandArm, false),
      one(floorColor, true), one(floorNormal, false), one(floorArm, false),
      one(woodColor, true), one(woodNormal, false),
    ]);
    env.mapping = THREE.EquirectangularReflectionMapping;
    return { env, tex: { sand: { color: sc, normal: sn, arm: sa }, floor: { color: fc, normal: fn, arm: fa }, wood: { color: wc, normal: wn } } };
  })().catch((e: unknown) => { loading = undefined; throw e; });
  return loading;
}

const TRI_HEAD = /* glsl */ `
vec3 triW(vec3 n) { vec3 w = pow(abs(n), vec3(5.0)); return w / dot(w, vec3(1.0)); }
vec3 triC(sampler2D t, vec3 p, vec3 w) { return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }
vec3 triN(sampler2D t, vec3 p, vec3 w) {
  vec2 a = texture2D(t, p.zy).xy * 2.0 - 1.0; vec2 b = texture2D(t, p.xz).xy * 2.0 - 1.0; vec2 c = texture2D(t, p.xy).xy * 2.0 - 1.0;
  return vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z;
}
`;

export interface MatOpts {
  rough?: number;
  metal?: number;
  side?: THREE.Side;
  cut?: string;
  /** Extra colour code after the texture. */
  after?: string;
  uniforms?: Uniforms;
  vertexHead?: string;
  vertexMain?: string;
  /** Extra shader functions. */
  fragmentHead?: string;
  /** Bends the normal instead of the usual relief. */
  bend?: string;
  /** Every different shader code needs its own key. */
  key?: string;
  transparent?: boolean;
}
export interface TexOpts extends MatOpts {
  /** Texture repeats per dm. */
  scale?: number;
  tint?: THREE.ColorRepresentation;
  bump?: number;
}

export class Studio {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1.9, 0.05, 120);
  readonly assets: StudioAssets;
  /** Shared by all materials: film time in seconds. */
  readonly time = { value: 0 };
  readonly grade = { exposure: 1, bloom: 0.42, fade: 0 };
  private readonly target: THREE.WebGLRenderTarget;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private finish: ShaderPass;
  private readonly trash: { dispose(): void }[] = [];

  constructor(canvas: HTMLCanvasElement, assets: StudioAssets) {
    this.assets = assets;
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer = r;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.environment = assets.env;
    this.scene.background = assets.env;
    this.scene.backgroundBlurriness = 0.16;
    this.scene.backgroundIntensity = 0.12;
    this.scene.environmentIntensity = 0.5;
    const target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 });
    this.target = target;
    this.composer = new EffectComposer(r, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(8, 8), 0.2, 0.62, 1.15);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.finish = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uFade: { value: 0 }, uTime: this.time, uAspect: { value: 1.9 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uFade; uniform float uTime; varying vec2 vUv;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          vec2 q = vUv - 0.5;
          c *= 1.0 - 0.62 * smoothstep(0.16, 0.72, dot(q, q) * 1.55);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(c * vec3(0.95, 0.99, 1.07), c * vec3(1.04, 1.0, 0.955), smoothstep(0.05, 0.6, l)); // cool shadows, warm lights
          c += (h(vUv * 917.0 + fract(uTime)) - 0.5) * 0.018;
          gl_FragColor = vec4(c * (1.0 - uFade), 1.0);
        }`,
    });
    this.composer.addPass(this.finish);
  }

  /** Registers something to free with the studio. */
  keep<T extends { dispose(): void }>(x: T): T { this.trash.push(x); return x; }

  /** Photo texture projected from three sides, so that no mesh needs texture coordinates. */
  textured(kind: Surface, o: TexOpts = {}): THREE.MeshStandardMaterial {
    const t = this.assets.tex[kind];
    const m = new THREE.MeshStandardMaterial({ color: o.tint ?? '#ffffff', roughness: o.rough ?? 1, metalness: o.metal ?? 0, side: o.side ?? THREE.FrontSide, transparent: o.transparent ?? false });
    return this.keep(patch(m, {
      key: `tex-${kind}-${o.key ?? ''}`,
      uniforms: { tCol: { value: t.color }, tNor: { value: t.normal }, ...(t.arm ? { tArm: { value: t.arm } } : {}), uTex: { value: o.scale ?? 0.5 }, uBump: { value: o.bump ?? 1 }, uTime: this.time, ...(o.uniforms ?? {}) },
      vertexHead: o.vertexHead,
      vertexMain: o.vertexMain,
      fragmentHead: TRI_HEAD + ELBOW_GLSL + GLOW_GLSL + (o.fragmentHead ?? ''),
      cut: o.cut,
      surface: `vec3 tw = triW(on); diffuseColor.rgb *= triC(tCol, vOP * uTex, tw);
        ${t.arm ? 'vec3 arm = triC(tArm, vOP * uTex, tw); diffuseColor.rgb *= mix(0.45, 1.0, arm.r); rough *= mix(0.55, 1.0, arm.g);' : ''}
        ${o.after ?? ''}`,
      bend: 'bent = normalize(on + triN(tNor, vOP * uTex, triW(on)) * uBump * relief);',
    }));
  }

  /** Painted or bare steel with fine scratches and worn paint. */
  steel(color: THREE.ColorRepresentation, o: MatOpts & { wear?: number; bump?: number } = {}): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.45, metalness: o.metal ?? 0.85, side: o.side ?? THREE.FrontSide, transparent: o.transparent ?? false });
    return this.keep(patch(m, {
      key: `steel-${o.key ?? ''}`,
      uniforms: { uWear: { value: o.wear ?? 0.4 }, uBump: { value: o.bump ?? 0.05 }, uTime: this.time, ...(o.uniforms ?? {}) },
      vertexHead: o.vertexHead,
      vertexMain: o.vertexMain,
      fragmentHead: ELBOW_GLSL + GLOW_GLSL + (o.fragmentHead ?? ''),
      cut: o.cut,
      surface: `float w1 = fbm3(vOP * 2.6); float w2 = fbm3(vOP * vec3(60.0, 14.0, 9.0));
        rough *= mix(0.8, 1.35, w1) * mix(0.92, 1.1, w2);
        diffuseColor.rgb *= mix(1.0, mix(0.55, 1.12, smoothstep(0.32, 0.68, w1)), uWear) * mix(0.96, 1.04, w2);
        ${o.after ?? ''}`,
      bend: o.bend ?? 'bent = normalize(on + (vec3(fn3(vOP * 22.0), fn3(vOP * 22.0 + 5.0), fn3(vOP * 22.0 + 9.0)) - 0.5) * uBump * relief);',
    }));
  }

  /** Mesh with the shadow that belongs to its material. */
  mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D = this.scene, o: { cast?: boolean; receive?: boolean } = {}): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = o.cast ?? true;
    m.receiveShadow = o.receive ?? true;
    if (mat.userData.depth) m.customDepthMaterial = mat.userData.depth as THREE.Material;
    parent.add(m);
    return m;
  }

  resize(w: number, h: number, dpr: number) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Compiles all materials of the scene without blocking the page. */
  async compile(): Promise<void> {
    this.renderer.setRenderTarget(this.target);
    const done = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    await done;
  }

  render() {
    this.renderer.toneMappingExposure = this.grade.exposure;
    this.bloom.strength = this.grade.bloom;
    this.finish.uniforms.uFade.value = this.grade.fade;
    this.composer.render();
  }

  dispose() {
    this.scene.traverse((o) => { const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined; g?.dispose(); });
    this.trash.forEach((x) => x.dispose());
    this.composer.dispose();
    this.renderer.dispose();
  }
}
