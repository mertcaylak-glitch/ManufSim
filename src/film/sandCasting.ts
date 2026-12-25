/** The sand casting film: builds the sets and puts every actor into the state that the script gives for the time t. */
import * as THREE from 'three';
import { BOX, CUT_Y, E, FL, FULL_Y, PRINT, RISER, RISERS, SPRUE, XA, ZB, inMetal, type V3 } from './elbow';
import { CELLS, GATE_S, LEVEL_GLSL, levelAlong, levelsAt } from './elbowFlow';
import { lightShaft, Puffs, rng, Sparks } from './fx';
import {
  bar, box, castingGeo, coreGeo, cyl, flaskGeo, flat, levelStrip, LUG_X, lugGeo, merge, outerGeo, patternGeo, printGeo, rect, riserGeo, runnerGeo, sprueGeo, tube, upright, wellGeo,
} from './geo';
import { CHAPTERS, COPE_AT, DURATION, FILL, FLOOR, pose, SHAKE, SHOTS, STREAM, type Pose } from './sandScript';
import type { Uniforms } from './shading';
import type { MatOpts, Studio, TexOpts } from './studio';
import { dipAt, ease, lin, mix, shotAt, shotCam } from './timing';
import type { Film, FilmActor, FilmLabel } from './types';

type G = THREE.Group;
const PI = Math.PI;
const PLATE = 0.14;
const LIP: V3 = [SPRUE.x + 0.44, 3.05, SPRUE.z];

const SAND = '#7d6d5c';
const CORE_SAND = '#e2c48f';
const PAINT = '#24505a';

/** Ladle: outer and lining radius at the height y above its bottom. */
const LADLE = { h: 1.7, r0: 0.74, r1: 0.92, wall: 0.13, floor: 0.16, lip: 0.24 } as const;

function create(studio: Studio): FilmActor {
  const { scene, camera } = studio;
  const group = (parent: THREE.Object3D = scene): G => { const g = new THREE.Group(); parent.add(g); return g; };

  // ───────────── shared uniforms ─────────────
  const clip: Uniforms = { uClipY: { value: 9 }, uClipX: { value: -9 }, uScan: { value: 0 } };
  const CLIP = 'edge = min(edge, min(uClipY - vOP.y, vOP.x - uClipX));';
  // the light line fades before the cut reaches the parting plane: the whole flat face would light up there
  const SCANLINE = 'glowing += vec3(0.25, 0.75, 1.0) * uScan * smoothstep(0.0, 0.07, uClipY - 0.035) * smoothstep(0.035, 0.0, abs(vOP.y - uClipY));';

  // ───────────── materials ─────────────
  const sand = (key: string, cut: string, o: TexOpts = {}) =>
    studio.textured('sand', { tint: SAND, scale: 0.42, bump: 1.1, key: `mold-${key}`, cut: `${cut} ${CLIP}`, ...o, after: `diffuseColor.rgb *= 0.82 + 0.36 * fbm3(vOP * 1.9); ${o.after ?? ''} ${SCANLINE}`, uniforms: { ...clip, ...o.uniforms } });
  const coreSand = (key: string, cut?: string, o: TexOpts = {}) => studio.textured('sand', { tint: CORE_SAND, scale: 0.6, bump: 0.7, key: `core-${key}`, cut, ...o });
  const CUTFACE = 'if (!gl_FrontFacing) { diffuseColor.rgb = vec3(0.30, 0.10, 0.06); rough = 1.4; }';
  const flaskMat = studio.steel(PAINT, { metal: 0.25, rough: 0.5, wear: 0.75, side: THREE.DoubleSide, key: 'flask', cut: CLIP, uniforms: clip, after: `float worn = smoothstep(0.62, 0.70, fbm3(vOP * vec3(6.0, 9.0, 6.0))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.075, 0.05), worn * 0.85); diffuseColor.rgb *= 0.7 + 0.5 * fn3(vOP * 2.0); rough *= mix(1.0, 1.5, worn); ${CUTFACE} ${SCANLINE}` });
  const iron = studio.steel('#5b5e63', { metal: 0.8, rough: 0.5, wear: 0.6, key: 'iron' });
  const dark = studio.steel('#2b2d30', { metal: 0.6, rough: 0.6, wear: 0.5, key: 'dark' });
  const bright = studio.steel('#c9cdd2', { metal: 1, rough: 0.24, wear: 0.15, key: 'bright' });
  const alu = studio.steel('#5d6268', { metal: 0.6, rough: 0.72, wear: 0.35, key: 'alu' });
  const wood = studio.textured('wood', { scale: 0.32, rough: 0.55, bump: 0.35, tint: '#e8b777', key: 'pattern' });
  const board = studio.textured('wood', { scale: 0.2, rough: 0.9, bump: 0.8, tint: '#7d5f43', key: 'board' });
  const red = studio.textured('wood', { scale: 0.32, rough: 0.42, bump: 0.2, tint: '#c23b22', key: 'print' });
  const yellow = studio.steel('#d99a1c', { metal: 0.1, rough: 0.45, wear: 0.5, key: 'yellow' });

  /** Skin of a steel casting: dark scale with a grain from the sand; `uHot` = temperature (°C), `uBlast` = blasted clean. */
  const skinU: Uniforms = { uHot: { value: 20 }, uBlast: { value: 0 }, uMach: { value: 0 } };
  const SKIN = `
    float sc = fbm3(vOP * 5.0); float grit = fn3(vOP * 46.0) * 0.6 + fn3(vOP * 95.0) * 0.4;
    vec3 raw = mix(vec3(0.105, 0.085, 0.075), vec3(0.20, 0.155, 0.125), sc) * mix(0.75, 1.2, grit);
    vec3 clean = mix(vec3(0.245, 0.25, 0.262), vec3(0.285, 0.29, 0.30), sc) * mix(0.72, 1.12, grit);
    float bl = smoothstep(0.0, 0.18, uBlast * 1.25 - 0.1 - 0.35 * fbm3(vOP * 1.3) + 0.12 * sc);
    diffuseColor.rgb = mix(raw, clean, bl); rough = mix(1.5, mix(0.92, 1.12, grit), bl); shine = 0.6 * bl;
    float mass = smoothstep(0.45, 0.75, abs(vOP.y));
    glowing += heatGlow(uHot + (sc - 0.55) * 420.0 - grit * 60.0 + 90.0 * mass) * 0.75;`;
  const skin = (key: string, o: MatOpts = {}) => studio.steel('#ffffff', { metal: 0.55, rough: 0.55, wear: 0, bump: 0.3, key: `skin-${key}`, ...o, uniforms: { ...skinU, ...o.uniforms }, after: `${SKIN} ${o.after ?? ''}` });

  // ───────────── hall ─────────────
  const floor = studio.mesh(flat(80, 80, [0, 1, 0], [0, FLOOR, 0]), studio.textured('floor', { scale: 0.09, tint: '#8d8983', rough: 0.85, bump: 0.7, key: 'floor', transparent: true, after: 'float far = length(vOP.xz); alpha = 1.0 - smoothstep(11.0, 26.0, far); diffuseColor.rgb *= 0.25 + 0.75 * exp(-far * far / 150.0);' }), scene, { cast: false });
  floor.renderOrder = -1;
  scene.fog = new THREE.FogExp2('#0b0a0a', 0.018);
  const key = new THREE.SpotLight('#ffe2bd', 1, 0, 0.42, 0.85, 1.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 5;
  key.shadow.camera.near = 3;
  key.shadow.camera.far = 30;
  const rim = new THREE.SpotLight('#9cc3ff', 1, 0, 0.5, 0.9, 1.4);
  const fill = new THREE.DirectionalLight('#cfdcf0', 1);
  scene.add(key, key.target, rim, rim.target, fill, fill.target);
  const meltLight = new THREE.PointLight('#ff8a35', 0, 26, 1.6);
  const pourLight = new THREE.PointLight('#ffa250', 0, 30, 1.6);
  scene.add(meltLight, pourLight);
  const shaft = lightShaft(studio, [-6.5, 9.5, -6.5], [1.2, FLOOR - 1, 1], 0.5, 3.6, '#ffdcb0');

  // ═════════════ finished part ═════════════
  const hero = group();
  const heroTurn = group(hero);
  const partAt = group(heroTurn);
  partAt.position.set(-0.05, 0, -0.05);
  const holes = (n: number, pc: number, r: number) => `
    vec2 pq = elPath(vOP.xz);
    if (uMach > 0.5 && (pq.y < ${FL.a0.toFixed(4)} + 0.001 || pq.y > ${FL.b0.toFixed(4)} - 0.001)) {
      vec2 c = pq.y < 0.0 ? vec2(vOP.x - ${XA.toFixed(4)}, vOP.y) : vec2(vOP.z - ${ZB.toFixed(4)}, vOP.y);
      float a = atan(c.y, c.x); float st = ${((2 * PI) / n).toFixed(6)}; a = mod(a, st) - 0.5 * st;
      edge = length(vec2(cos(a), sin(a)) * length(c) - vec2(${pc.toFixed(4)}, 0.0)) - ${r.toFixed(4)};
    }`;
  const BOLT = { n: 6, pc: 0.6, r: 0.048 };
  studio.mesh(castingGeo(0.012), skin('hero', {
    side: THREE.FrontSide, cut: holes(BOLT.n, BOLT.pc, BOLT.r),
    after: `vec2 mq = elPath(vOP.xz); float face = max(step(mq.y, ${(FL.a1 + 0.004).toFixed(4)}), step(${(FL.b1 - 0.004).toFixed(4)}, mq.y));
      float rr = length(vec2(mq.x, vOP.y)); float mc = face * smoothstep(0.0, 0.03, uMach * 0.8 - rr);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.73, 0.75) * (0.95 + 0.05 * sin(rr * 260.0) * (1.0 - smoothstep(0.4, 1.6, fwidth(rr * 260.0)))), mc); shine = mix(shine, 0.75, mc); relief = mix(1.0, 0.04, mc); rough = mix(rough, 0.6, mc);`,
  }), partAt);
  const boltWalls = group(partAt);
  for (let i = 0; i < BOLT.n; i++) {
    const a = ((i + 0.5) / BOLT.n) * 2 * PI;
    const [c, s] = [Math.cos(a) * BOLT.pc, Math.sin(a) * BOLT.pc];
    const m = studio.steel('#a9adb2', { metal: 1, rough: 0.35, wear: 0.1, side: THREE.BackSide, key: 'bolt' });
    studio.mesh(tube([[0, BOLT.r], [0.22, BOLT.r]], (z) => ({ p: [XA + c, s, E.cz + FL.a1 + z], t: [0, 0, 1], side: [-1, 0, 0] }), { seg: 24 }), m, boltWalls, { cast: false });
    studio.mesh(tube([[0, BOLT.r], [0.22, BOLT.r]], (x) => ({ p: [E.cx - 0.39 + x, s, ZB + c], t: [1, 0, 0], side: [0, 0, 1] }), { seg: 24 }), m, boltWalls, { cast: false });
  }
  const PLINTH = 0.12;
  studio.mesh(merge([cyl(2, PLINTH, 0, FLOOR + PLINTH / 2, 0, 'y', 96), cyl(1.86, 0.02, 0, FLOOR + PLINTH + 0.006, 0, 'y', 96)]), dark, heroTurn);
  heroTurn.position.y = 0;
  partAt.position.y = FLOOR + PLINTH + 0.016 + FL.r;
  const blastJet = new Sparks(studio, { n: 900, at: [2.6, 0.7, 2.2], dir: [-1, -0.42, -0.86], spread: 0.16, speed: [16, 24], g: 6, life: 0.3, width: 0.0045, streak: 0.006, window: [95.1, 97.2], floor: FLOOR + 0.1, grain: '#aeb4bb', drag: 0.4, bright: 0.8 }, 21);
  const blastDust = new Puffs(studio, { n: 16, at: [0, -0.4, 0.2], jitter: [1.1, 0.4, 0.9], kind: 'smoke', rise: 0.5, size: [0.3, 1.1], life: 1.3, window: [95.3, 97], color: '#8d8b88', strength: 0.22 }, 5);

  // ═════════════ the mold ═════════════
  const mold = group();
  const drag = group(mold);
  const cope = group(mold);
  const patternMeshes = (sign: 1 | -1, parent: G) => {
    studio.mesh(patternGeo(sign), wood, parent);
    studio.mesh(printGeo(sign), red, parent);
    // flat side of the split pattern
    const face = () => flat(3.4, 3.4, [0, -sign as 1 | -1, 0], [0, 0, 0]);
    const q = 'vec3(vOP.x, 0.0, vOP.z)';
    studio.mesh(face(), studio.textured('wood', { scale: 0.32, rough: 0.55, bump: 0.35, tint: '#e8b777', key: 'split', cut: `edge = elOut(${q});` }), parent);
    studio.mesh(face(), studio.textured('wood', { scale: 0.32, rough: 0.42, bump: 0.2, tint: '#c23b22', key: 'split-print', cut: `edge = min(elCor(${q}), -elOut(${q}));` }), parent);
  };

  // drag
  const boardMesh = studio.mesh(merge([-1.6, -0.8, 0, 0.8, 1.6].map((z) => box(5.2, 0.07, 0.72, 0, FLOOR + 0.1, z)).concat([-2, 0, 2].map((x) => box(0.4, 0.07, 4, x, FLOOR + 0.035, 0)))), board, mold);
  const dragFlask = group(drag);
  studio.mesh(merge([flaskGeo(-BOX.drag, 0, BOX.hx, BOX.hz), lugGeo(-0.3, -0.005)]), flaskMat, dragFlask);
  const dragSand = group(drag);
  studio.mesh(flat(2 * BOX.hx, 2 * BOX.hz, [0, 1, 0], [0, 0, 0]), sand('drag-top', 'edge = -elVoid(vec3(vOP.x, -0.0005, vOP.z));'), dragSand, { cast: true });
  const liner = (k: string, others: string, lower: boolean, geo: THREE.BufferGeometry, parent: G) =>
    studio.mesh(geo, sand(`liner-${k}`, `edge = min(0.003 - ${others}, ${lower ? '0.0005 - vOP.y' : 'vOP.y + 0.0005'});`, { side: THREE.BackSide, bump: 0.7 }), parent);
  liner('outer-d', 'max(elCor(vOP), max(elRun(vOP), elWel(vOP)))', true, outerGeo(), dragSand);
  liner('core-d', 'elOut(vOP)', true, coreGeo(), dragSand);
  liner('run', 'max(elOut(vOP), elWel(vOP))', true, runnerGeo(), dragSand);
  liner('well', 'elRun(vOP)', true, tube([[-SPRUE.well, 0], [-SPRUE.well, SPRUE.rWell], [0, SPRUE.rWell]], upright(SPRUE.x, SPRUE.z)), dragSand);

  /** Surface of the sand while the flask is filled, rammed and struck off. */
  const heap = (sign: 1 | -1, depth: number): { mesh: THREE.Mesh; u: Uniforms } => {
    const u: Uniforms = { uFill: { value: 0 }, uMound: { value: 0 }, uRough: { value: 1 }, uStrike: { value: -9 }, uChute: { value: 0 }, uDent: { value: 0 }, uR1: { value: new THREE.Vector3() }, uR2: { value: new THREE.Vector3() }, uHeap: { value: 0 } };
    const H = `
      float heapH(vec2 p) {
        float r = length(p - vec2(uChute, 0.0));
        float h = uFill + uMound * (1.6 * exp(-r * r / 0.9) - 0.42) + uRough * (0.3 * (fbm3(vec3(p * 1.5, 1.0)) - 0.47) + 0.12 * (fbm3(vec3(p * 5.3, 4.0)) - 0.47));
        h -= uDent * 0.12 * (exp(-dot(p - uR1.xz, p - uR1.xz) / 0.05) + exp(-dot(p - uR2.xz, p - uR2.xz) / 0.05));
        float d = p.x - uStrike;
        h = max(h, ${depth.toFixed(3)} + uHeap * 0.26 * exp(-(d - 0.12) * (d - 0.12) / 0.03) * step(0.0, d));
        if (d < 0.0) h = ${depth.toFixed(3)};
        float wall = min(${BOX.hx.toFixed(3)} - abs(p.x), ${BOX.hz.toFixed(3)} - abs(p.y));
        h = min(h, ${depth.toFixed(3)} - 0.015 + 1.1 * max(wall, 0.0));
        return max(h, 0.012);
      }`;
    const m = sand(`heap${sign}`, sign > 0 ? `edge = -elVoid(vec3(vOP.x, ${BOX.cope.toFixed(3)}, vOP.z));` : 'edge = 1.0;', {
      uniforms: u, bump: 1.4,
      vertexHead: H.replace(`h = max(h, ${depth.toFixed(3)}`, `if (uStrike > -2.6) h = max(h, ${depth.toFixed(3)}`),
      vertexMain: `{ vec2 q = position.xz; float h0 = heapH(q); float hx = heapH(q + vec2(0.02, 0.0)); float hz = heapH(q + vec2(0.0, 0.02));
        transformed.y = ${sign.toFixed(1)} * h0; vOP = transformed; vON = normalize(vec3((h0 - hx) / 0.02, ${sign.toFixed(1)}, (h0 - hz) / 0.02)); vIN = vON; }`,
    });
    const mesh = studio.mesh(flat(2 * BOX.hx, 2 * BOX.hz, [0, sign, 0], [0, 0, 0], 170), m, sign > 0 ? cope : drag, { cast: true });
    mesh.frustumCulled = false;
    return { mesh, u };
  };
  const dragHeap = heap(-1, BOX.drag);
  const copeHeap = heap(1, BOX.cope);

  // plate with the drag half of the pattern, runner and well
  const dragPlate = group(drag);
  const plateGeo = (y: number) => merge([box(5.1, PLATE, 4.3, 0, y, 0, 0.03), ...[-1, 1].flatMap((s) => [-1.5, 1.5].map((z) => cyl(0.07, 0.3, s * LUG_X * 0.98, y, z * 0.92, 'y', 20)))]);
  const dragPlateMesh = studio.mesh(plateGeo(PLATE / 2), alu, dragPlate);
  const dragPattern = group(dragPlate);
  patternMeshes(-1, dragPattern);
  const WOODCUT = 'edge = min(0.001 - vOP.y, 0.004 - elOut(vOP));';
  const woodHalf = studio.textured('wood', { scale: 0.32, rough: 0.55, bump: 0.35, tint: '#d9a464', key: 'runner-half', cut: WOODCUT });
  const gatePattern = group(dragPlate);
  studio.mesh(runnerGeo(), woodHalf, gatePattern);
  studio.mesh(wellGeo(), woodHalf, gatePattern);

  // cope and its plate
  const copeBody = group(cope);
  studio.mesh(merge([flaskGeo(0, BOX.cope, BOX.hx, BOX.hz), lugGeo(0.005, 0.3)]), flaskMat, copeBody);
  const pinsGeo = merge([-1, 1].flatMap((s) => [-1.5, 1.5].map((z) => cyl(0.075, 0.95, s * LUG_X, 0.05, z, 'y', 20))));
  const closingPins = studio.mesh(pinsGeo, iron, cope);
  const copeSand = group(cope);
  studio.mesh(flat(2 * BOX.hx, 2 * BOX.hz, [0, -1, 0], [0, 0, 0]), sand('cope-bottom', 'edge = -elVoid(vec3(vOP.x, 0.0005, vOP.z));'), copeSand);
  liner('outer-c', 'max(elCor(vOP), elRis(vOP))', false, outerGeo(), copeSand);
  liner('core-c', 'elOut(vOP)', false, coreGeo(), copeSand);
  liner('sprue', '-1.0', false, sprueGeo(BOX.cope, false), copeSand);
  RISERS.forEach((q, i) => liner(`riser${i}`, 'elOut(vOP)', false, riserGeo(q, RISER.y0, BOX.cope, false), copeSand));
  const copeCap = studio.mesh(flat(2 * BOX.hx, 2 * BOX.hz, [0, 1, 0], [0, 0, 0]), studio.textured('sand', { tint: SAND, scale: 0.42, bump: 1, key: 'cap-y', cut: 'edge = min(-elVoid(vec3(vOP.x, max(uClipY, 0.0005), vOP.z)), 1.0);', uniforms: clip, after: 'diffuseColor.rgb *= 0.82 + 0.36 * fbm3(vOP * 1.9); float rimv = elVoid(vec3(vOP.x, max(uClipY, 0.0005), vOP.z)); glowing += vec3(0.25, 0.75, 1.0) * uScan * (0.06 + 0.8 * smoothstep(-0.03, 0.0, rimv));' }), cope, { cast: false });
  const copePlate = group(mold);
  studio.mesh(plateGeo(-PLATE / 2), alu, copePlate);
  const copePattern = group(copePlate);
  patternMeshes(1, copePattern);

  // wooden inserts for sprue and risers
  const inserts = group(cope);
  const TOPP = BOX.cope + 0.22;
  const insertSprue = group(inserts);
  studio.mesh(merge([sprueGeo(TOPP, true), cyl(0.05, 0.3, SPRUE.x, TOPP + 0.15, SPRUE.z), cyl(0.05, 0.4, SPRUE.x, TOPP + 0.32, SPRUE.z, 'x')]), wood, insertSprue);
  const insertRisers = RISERS.map((q) => {
    const g = group(inserts);
    studio.mesh(merge([riserGeo(q, RISER.y0 + 0.1, TOPP, true), cyl(0.05, 0.3, q.x, TOPP + 0.15, q.z), cyl(0.05, 0.4, q.x, TOPP + 0.32, q.z, 'x')]), wood, g);
    return g;
  });

  // glass cope: faint edges of everything above the cut
  const ghostU: Uniforms = { ...clip, uGhost: { value: 0 } };
  const ghostMat = studio.keep(new THREE.ShaderMaterial({
    uniforms: ghostU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main() { vY = position.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec3 vN; varying vec3 vV; varying float vY; uniform float uClipY; uniform float uGhost;
      void main() { if (vY < uClipY) discard; float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(0.42, 0.72, 1.0) * uGhost * (0.012 + 0.5 * pow(f, 3.2)), 1.0); }`,
  }));
  const ghost = group(cope);
  for (const g of [sprueGeo(BOX.cope, false), ...RISERS.map((q) => riserGeo(q, RISER.y0 + 0.06, BOX.cope, false))]) studio.mesh(g, ghostMat, ghost, { cast: false, receive: false });
  const edgeMat = studio.keep(new THREE.LineBasicMaterial({ color: '#6fb4ff', transparent: true, opacity: 0.4, depthWrite: false }));
  const frameLines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * BOX.hx + 0.2, BOX.cope, 2 * BOX.hz + 0.2).translate(0, BOX.cope / 2, 0)), edgeMat);
  ghost.add(frameLines);

  // core
  const coreRoot = group();
  const cutU: Uniforms = { uCutM: { value: 9 }, uClipX: clip.uClipX, uHotCore: { value: 0 } };
  const COREHOT = 'glowing += heatGlow(480.0 + 700.0 * uHotCore) * 0.35 * uHotCore;';
  studio.mesh(coreGeo(), coreSand('body', 'edge = min(uCutM - vOP.y, vOP.x - uClipX);', { uniforms: cutU, after: COREHOT }), coreRoot);
  const coreCapY = studio.mesh(flat(3.4, 3.4, [0, 1, 0], [0, 0, 0]), coreSand('cap-y', 'edge = elCor(vec3(vOP.x, uCutM, vOP.z));', { uniforms: cutU }), mold, { cast: false });
  const secX = group(mold);
  const secMat = (cut: string, k: string) => ({ cut: `vec3 q = vec3(uClipX, vOP.y, vOP.z); ${cut}`, key: `sec-${k}` });
  studio.mesh(flat(2 * BOX.hz, BOX.cope + BOX.drag, [-1, 0, 0], [0, (BOX.cope - BOX.drag) / 2, 0]), studio.textured('sand', { tint: SAND, scale: 0.42, bump: 0.9, ...secMat('edge = -elVoid(q);', 'sand'), uniforms: clip, after: 'diffuseColor.rgb *= 0.82 + 0.36 * fbm3(vOP * 1.9); diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.012, 0.0, abs(vOP.y)); diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(-0.16, 0.0, elVoid(vec3(uClipX, vOP.y, vOP.z)));' }), secX, { cast: false });
  studio.mesh(flat(2.4, 1.2, [-1, 0, 0], [0, 0, ZB]), coreSand('sec', 'edge = elCor(vec3(uClipX, vOP.y, vOP.z));', { uniforms: cutU }), secX, { cast: false });

  // ───────────── melt ─────────────
  // heights of the running metal along the pipe, one row for the present moment
  const levelRow = new Float32Array(CELLS).fill(-9);
  const levelTex = new THREE.DataTexture(levelRow, CELLS, 1, THREE.RedFormat, THREE.FloatType);
  levelTex.needsUpdate = true;
  studio.keep(levelTex);
  const meltU: Uniforms = {
    uCup: { value: 1 }, uSprueY: { value: 9 }, uRunner: { value: 0 }, uLv: { value: levelTex }, uTemp: { value: 1550 }, uSkin: { value: 1550 }, uCutM: cutU.uCutM, uClipX: clip.uClipX, uFront: { value: 0 }, uSink: { value: 0 },
  };
  const MELT = `
    float ox = fbm3(vOP * 3.2 + vec3(0.0, -uTime * 0.16, uTime * 0.1)); float fine = fn3(vOP * 17.0 + uTime * 0.7);
    diffuseColor.rgb = vec3(0.09, 0.05, 0.03); rough = 0.75;
    glowing += heatGlow(uSkin - 300.0 * smoothstep(0.42, 0.64, ox) - 90.0 * fine);`;
  /** Temperature in a section: melt inside, solid shell of the thickness uFront along the walls. */
  const FROZEN = (dist: string) => `
    float dw = ${dist}; float solid = smoothstep(0.007, -0.007, dw - uFront);
    float shellT = mix(1190.0, 700.0, clamp((uFront - dw) / 0.13, 0.0, 1.0)) - 420.0 * max(0.0, uFront - 0.09);
    diffuseColor.rgb = mix(vec3(0.08, 0.05, 0.03), vec3(0.06, 0.055, 0.052), solid);
    float gr = fn3(vOP * vec3(30.0) + 3.0);
    glowing = mix(heatGlow(uTemp - 70.0 * fbm3(vOP * 5.0 + uTime * 0.12)), heatGlow(shellT + 60.0 * (gr - 0.5)), solid);
    glowing += vec3(1.0, 0.75, 0.4) * 2.2 * smoothstep(0.012, 0.0, abs(dw - uFront)) * step(0.004, uFront);`;
  const melt = group(mold);
  const meltMat = (k: string, cut: string, after = MELT) => studio.steel('#ffffff', { metal: 0.3, rough: 0.5, wear: 0, bump: 0.12, key: `melt-${k}`, cut, uniforms: meltU, after, fragmentHead: LEVEL_GLSL });
  const MCLIP = 'edge = min(edge, min(uCutM - vOP.y, vOP.x - uClipX));';
  studio.mesh(castingGeo(), meltMat('part', `edge = min(lvAt(vOP.xz) - vOP.y, 0.004 - elGate(vOP)); ${MCLIP}`), melt, { cast: false });
  RISERS.forEach((q) => studio.mesh(riserGeo(q, RISER.y0, FULL_Y, false), meltMat('riser', `edge = min(lvAt(vOP.xz) - vOP.y, 0.004 - elOut(vOP)); ${MCLIP}`), melt, { cast: false }));
  studio.mesh(sprueGeo(FULL_Y, false), meltMat('sprue', `edge = min(vOP.y - uSprueY, uCup - vOP.y); ${MCLIP}`), melt, { cast: false });
  studio.mesh(merge([runnerGeo()]), meltMat('runner', `edge = min(min(-vOP.y, 0.004 - elOut(vOP)), uRunner * 1.06 - elRunQ(vOP.xz)); ${MCLIP}`), melt, { cast: false });
  studio.mesh(wellGeo(), meltMat('well', 'edge = min(min(-vOP.y, uRunner * 20.0 - 0.02), vOP.x - uClipX);'), melt, { cast: false });
  const gateFall = studio.mesh(bar([[0.72, -0.05, 0.655], [0.61, -0.06, 0.605], [0.53, -0.13, 0.568], [0.485, -0.27, 0.547], [0.47, -0.46, 0.54]], 0.085, 30), meltMat('gate', 'edge = min(-vOP.y, uRunner * 9.0 - 8.4);'), melt, { cast: false });
  const cupTop = studio.mesh(flat(1, 1, [0, 1, 0], [SPRUE.x, 0, SPRUE.z]), meltMat('cup', 'edge = elSpr(vec3(vOP.x, uCup, vOP.z)) - 0.002;'), melt, { cast: false });
  const runTop = studio.mesh(flat(2.2, 1.4, [0, 1, 0], [1.1, 0.001, 0.85]), meltMat('runtop', 'edge = min(min(max(elRun(vec3(vOP.x, 0.0, vOP.z)), elWel(vec3(vOP.x, 0.0, vOP.z))), 0.004 - elOut(vec3(vOP.x, 0.0, vOP.z))), uRunner * 1.06 - elRunQ(vOP.xz));', `${MELT} if (uFront > 0.001) { ${FROZEN('max(elRun(vec3(vOP.x, 0.0, vOP.z)), elWel(vec3(vOP.x, 0.0, vOP.z)))')} }`), melt, { cast: false });
  const surface = levelStrip();
  const levelTop = studio.mesh(surface.geo, meltMat('level', 'edge = min(max(elOut(vOP), elRis(vOP)), -elCor(vOP));'), melt, { cast: false });
  const metalCapY = studio.mesh(flat(3.4, 3.4, [0, 1, 0], [0, 0, 0]), meltMat('cap-y', 'vec3 q = vec3(vOP.x, uCutM, vOP.z); edge = min(max(elOut(q), elRis(q)), -elCor(q));', `vec3 q = vec3(vOP.x, uCutM, vOP.z); ${FROZEN('min(max(min(elOut(q), 0.112), elRis(q)), -elCor(q))')}`), melt, { cast: false });
  const sprueCapY = studio.mesh(flat(1, 1, [0, 1, 0], [SPRUE.x, 0, SPRUE.z]), meltMat('sprue-cap', 'edge = elSpr(vec3(vOP.x, max(uCutM, 0.001), vOP.z));', FROZEN('elSpr(vec3(vOP.x, max(uCutM, 0.001), vOP.z)) + 0.02')), melt, { cast: false });
  // vertical section through a flange and its riser; the surface in the riser sinks while it feeds the flange
  const RISX = 'vec3 q = vec3(uClipX, vOP.y, vOP.z);';
  studio.mesh(flat(2, 2.6, [-1, 0, 0], [0, 0.55, ZB]), meltMat('sec', `${RISX} float rz = abs(q.z - ${ZB.toFixed(4)}); edge = min(min(max(elOut(q), elRis(q)), -elCor(q)), ${FULL_Y.toFixed(3)} - uSink * (0.10 + 0.62 * exp(-rz * rz / 0.012)) - q.y);`,
    `${RISX} ${FROZEN('min(max(min(elOut(q), 0.112), min(elRis(q), 1.0) + 0.01), -elCor(q))')}`), secX, { cast: false });
  // edge of the melt light on the mold walls
  const boil = new Sparks(studio, { n: 260, at: [SPRUE.x, FULL_Y + 0.05, SPRUE.z], dir: [-0.1, 1, 0.25], spread: 0.95, speed: [3, 15], g: 42, life: 0.95, width: 0.008, streak: 0.022, jitter: [0.12, 0.02, 0.12], window: [STREAM[0] + 0.25, STREAM[1]], floor: BOX.cope + 0.01 }, 3);
  const boilBig = new Sparks(studio, { n: 60, at: [SPRUE.x, FULL_Y + 0.05, SPRUE.z], dir: [0, 1, 0.2], spread: 1.1, speed: [6, 22], g: 38, life: 1.5, width: 0.011, streak: 0.018, jitter: [0.1, 0.02, 0.1], window: [STREAM[0] + 0.3, STREAM[1]], floor: FLOOR + 0.02 }, 5);
  const riserFlames = RISERS.map((q, i) => new Puffs(studio, { n: 12, at: [q.x, FULL_Y + 0.16, q.z], jitter: [0.12, 0.05, 0.12], kind: 'flame', rise: 1, size: [0.2, 0.34], life: 0.75, window: [65.4 + i * 0.25, 69.4], strength: 0.5 }, 31 + i));
  const cupFlames = new Puffs(studio, { n: 16, at: [SPRUE.x, FULL_Y + 0.2, SPRUE.z], jitter: [0.26, 0.05, 0.26], kind: 'flame', rise: 1.7, size: [0.22, 0.42], life: 0.7, window: [STREAM[0] + 0.3, STREAM[1] + 1], strength: 0.32 }, 41);
  const pourSmoke = new Puffs(studio, { n: 34, at: [SPRUE.x - 0.1, FULL_Y + 0.7, SPRUE.z - 0.3], jitter: [0.5, 0.2, 0.5], kind: 'smoke', rise: 1.3, drift: [-0.25, 0, -0.25], size: [0.4, 1.7], life: 3.6, window: [STREAM[0] + 0.3, STREAM[1]], color: '#8a5a38', strength: 0.13 }, 43);

  // ───────────── stream and ladle ─────────────
  const [SV, SG] = [2, 60];
  const tEnd = Math.sqrt((2 * (LIP[1] - FULL_Y)) / SG);
  const streamU: Uniforms = { uTime: studio.time, uHead: { value: 0 }, uTail: { value: -1 } };
  const stream = new THREE.Mesh(
    tube(Array.from({ length: 41 }, (_, i): [number, number] => { const s = (tEnd * i) / 40; return [s, 0.1 / Math.sqrt(1 + 5.5 * s) + 0.02 * Math.exp(-s * 40)]; }), (s) => {
      const [vx, vy] = [-SV, -SG * s];
      const l = Math.hypot(vx, vy);
      return { p: [LIP[0] - SV * s, LIP[1] - 0.04 - (SG * s * s) / 2, LIP[2]], t: [vx / l, vy / l, 0], side: [-vy / l, vx / l, 0] };
    }, { seg: 28, step: 1 }),
    studio.keep(new THREE.ShaderMaterial({
      uniforms: streamU,
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vS; varying float vA; uniform float uTime;
        void main() { vS = sqrt(max(0.0, 2.0 * (${(LIP[1] - 0.04).toFixed(3)} - position.y) / ${SG.toFixed(1)}));
          vA = atan(normal.z, normal.x); float w = sin(vA * 3.0 + vS * 60.0 - uTime * 26.0) * 0.5 + sin(vA * 5.0 - vS * 90.0 + uTime * 33.0) * 0.5;
          vec3 q = position + normal * w * 0.012 * smoothstep(0.02, 0.12, vS); vec4 p = modelViewMatrix * vec4(q, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vV; varying float vS; varying float vA; uniform float uTime; uniform float uHead; uniform float uTail;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 x) { vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() { if (vS > uHead || vS < uTail) discard; float f = abs(dot(normalize(vN), normalize(vV)));
          float s = n(vec2(vA * 2.6, vS * 34.0 - uTime * 15.0)); gl_FragColor = vec4(mix(vec3(3.4, 1.15, 0.2), vec3(5.2, 2.6, 0.75), clamp(f * 1.1 - 0.35 * s, 0.0, 1.0)), 1.0); }`,
    })),
  );
  mold.add(stream);

  const ladle = group(mold);
  const ladleBody = group(ladle);
  const spoutify = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const a = Math.atan2(z, -x);
      const k = Math.exp(-((a / 0.3) ** 2)) * lin(y, LADLE.h - 0.55, LADLE.h) ** 1.6;
      const r = Math.hypot(x, z) || 1;
      p.setXYZ(i, x + (x / r) * LADLE.lip * k * lin(r, 0.3, 0.7), y - 0.05 * k, z + (z / r) * LADLE.lip * k * lin(r, 0.3, 0.7));
    }
    g.computeVertexNormals();
    return g;
  };
  const wallR = (y: number) => mix(LADLE.r0, LADLE.r1, y / LADLE.h);
  const shellGeo = merge([
    tube([[0, 0], [0, LADLE.r0 - 0.04], [0.04, LADLE.r0], [LADLE.h, LADLE.r1]], upright(), { seg: 96, step: 0.1 }),
  ]);
  studio.mesh(spoutify(shellGeo), studio.steel('#3a3633', { metal: 0.55, rough: 0.62, wear: 0.9, key: 'ladle', after: 'float hotRim = smoothstep(1.25, 1.75, vOP.y); glowing += heatGlow(430.0 + 420.0 * hotRim * fbm3(vOP * 4.0)) * 0.6;' }), ladleBody);
  const lining = studio.textured('sand', { tint: '#6d5b4d', scale: 0.7, bump: 1.3, key: 'lining', after: 'glowing += heatGlow(780.0 + 340.0 * fbm3(vOP * 3.0) + 160.0 * smoothstep(1.7, 0.6, vOP.y)) * 0.8;' });
  studio.mesh(spoutify(tube([[LADLE.h, LADLE.r1], [LADLE.h, LADLE.r1 - LADLE.wall], [LADLE.floor, LADLE.r0 - LADLE.wall], [LADLE.floor, 0]], upright(), { seg: 96, step: 0.1 })), lining, ladleBody);
  const YT = 0.98; // height of the trunnions
  studio.mesh(merge([
    ...[0.32, 1.32].map((y) => tube([[y - 0.05, wallR(y)], [y - 0.05, wallR(y) + 0.045], [y + 0.05, wallR(y) + 0.045], [y + 0.05, wallR(y)]], upright(), { seg: 72 })),
    cyl(0.1, 0.36, 0, YT, 1.03, 'z'), cyl(0.1, 0.36, 0, YT, -1.03, 'z'), cyl(0.19, 0.05, 0, YT, 0.9, 'z'), cyl(0.19, 0.05, 0, YT, -0.9, 'z'),
  ]), iron, ladleBody);
  const bail = group(ladle);
  studio.mesh(merge([
    bar([[0, 0, 1.12], [0, 0.9, 1.13], [0, 1.35, 0.98], [0, 1.62, 0.5], [0, 1.7, 0], [0, 1.62, -0.5], [0, 1.35, -0.98], [0, 0.9, -1.13], [0, 0, -1.12]], 0.065, 80),
    cyl(0.17, 0.09, 0, 0, 1.14, 'z'), cyl(0.17, 0.09, 0, 0, -1.14, 'z'),
    bar([[0, 1.66, 0.0], [0.13, 1.72, 0], [0.16, 1.9, 0], [0.02, 2.02, 0], [-0.13, 1.92, 0]], 0.05, 40), box(0.26, 0.42, 0.2, 0, 2.28, 0, 0.05), cyl(0.045, 9, 0, 6.9, 0.07), cyl(0.045, 9, 0, 6.9, -0.07),
  ]), iron, bail);
  const bathU: Uniforms = { uSkin: { value: 1530 }, uLocX: { value: new THREE.Vector3() }, uLocY: { value: new THREE.Vector3() }, uLoc0: { value: new THREE.Vector3() } };
  const bath = studio.mesh(flat(3.4, 2.4, [0, 1, 0], [0, 0, 0]), studio.steel('#ffffff', { metal: 0.3, rough: 0.5, wear: 0, bump: 0.1, key: 'bath', uniforms: bathU,
    cut: `vec2 w = vOP.xz + uLoc0.xz; vec3 l = vec3(dot(vec2(w.x, uLoc0.y), uLocX.xy), dot(vec2(w.x, uLoc0.y), uLocY.xy), w.y);
      float ang = atan(l.z, -l.x); float sp = ${LADLE.lip.toFixed(3)} * exp(-pow(ang / 0.3, 2.0)) * pow(clamp((l.y - ${(LADLE.h - 0.55).toFixed(3)}) / 0.55, 0.0, 1.0), 1.6);
      edge = min(mix(${LADLE.r0.toFixed(3)}, ${LADLE.r1.toFixed(3)}, l.y / ${LADLE.h.toFixed(3)}) - ${LADLE.wall.toFixed(3)} + sp - length(l.xz), min(l.y - ${LADLE.floor.toFixed(3)}, ${(LADLE.h + 0.05).toFixed(3)} - l.y));`,
    after: MELT }), mold, { cast: false });

  // weights on the cope
  const weights = group(mold);
  studio.mesh(merge([box(3.9, 0.42, 0.56, 0, 0, -1.46, 0.05), box(3.1, 0.42, 0.5, -0.55, 0, 1.52, 0.05), ...[[-1.2, -1.46], [1.2, -1.46], [-1.6, 1.52], [0.4, 1.52]].map(([x, z]) => bar([[x - 0.17, 0.18, z], [x - 0.15, 0.36, z], [x, 0.44, z], [x + 0.15, 0.36, z], [x + 0.17, 0.18, z]], 0.035, 24))]), iron, weights);
  weights.position.y = BOX.cope + 0.21;

  // tools for ramming
  const chute = group(mold);
  studio.mesh(merge([tube([[0, 0.34], [0.12, 0.34], [0.95, 1.0], [1.7, 1.0]], upright(), { seg: 4, step: 9 }), tube([[1.7, 0.95], [0.95, 0.95], [0.12, 0.29], [0, 0.29]], upright(), { seg: 4, step: 9 }), rect(0.76, 0.76, 0.05, 1.62, 1.72, 0.05)]), yellow, chute);
  const grainFall = new Sparks(studio, { n: 1500, at: [0, 2.6, 0], dir: [0, -1, 0], spread: 0.05, speed: [1, 3], g: 45, life: 0.5, width: 0.016, streak: 0.012, jitter: [0.2, 0.05, 0.2], window: [15.85, 19.45], grain: '#8d785f', drag: 0.1 }, 61);
  const sandStream = studio.mesh(tube([[0, 0.23], [-3.2, 0.16]].map(([s, r]): [number, number] => [-s, r]), (s) => ({ p: [0, -s, 0], t: [0, -1, 0], side: [1, 0, 0] }), { seg: 24, step: 0.05 }),
    studio.textured('sand', { tint: SAND, scale: 0.5, bump: 1.2, key: 'stream', cut: 'edge = vOP.y - uBot;', uniforms: { uBot: { value: -3 } }, vertexMain: 'transformed.xz *= 0.8 + 0.5 * fn3(vec3(position.x * 9.0, position.y * 3.0 + uTime * 13.0, position.z * 9.0)); vOP.y += 0.0;', after: 'diffuseColor.rgb *= 0.65 + 0.7 * fn3(vec3(vOP.x * 14.0, vOP.y * 4.0 + uTime * 18.0, vOP.z * 14.0));' }), mold);
  const sandDust = new Puffs(studio, { n: 14, at: [0, 0.2, 0], jitter: [0.9, 0.2, 0.9], kind: 'smoke', rise: 0.35, size: [0.3, 1], life: 1.6, window: [16.4, 19.6], color: '#9a876e', strength: 0.13 }, 71);
  const rammers = [0, 1].map(() => {
    const g = group(mold);
    studio.mesh(merge([cyl(0.17, 0.16, 0, 0.08, 0, 'y', 36), cyl(0.05, 1.4, 0, 0.8, 0)]), bright, g);
    const body = group(g);
    studio.mesh(merge([cyl(0.12, 1.1, 0, 1.75, 0), cyl(0.15, 0.1, 0, 1.25, 0), cyl(0.15, 0.1, 0, 2.3, 0), cyl(0.045, 0.9, 0, 2.1, 0, 'x')]), yellow, body);
    return { g, body };
  });
  const strike = studio.mesh(merge([box(0.09, 0.34, 4.7, 0, 0.17, 0, 0.015), box(0.26, 0.1, 0.3, 0, 0.38, 2.1, 0.04), box(0.26, 0.1, 0.3, 0, 0.38, -2.1, 0.04)]), bright, mold);

  // ═════════════ core box ═════════════
  const boxSet = group();
  boxSet.position.set(0.25, -0.62, 0.1);
  const BX = { x: -0.3, z: -0.17, w: 3.05, d: 3.05, h: 0.55 };
  const benchMesh = studio.mesh(box(5.4, 0.12, 4.4, BX.x, -BX.h - 0.06, BX.z, 0.03), dark, boxSet);
  const half = (lower: boolean) => {
    const g = group(boxSet);
    const s = lower ? -1 : 1;
    const m = (k: string, cut: string, side: THREE.Side = THREE.FrontSide) => studio.textured('wood', { scale: 0.26, rough: 0.6, bump: 0.35, tint: '#b98a55', key: `box-${k}${lower}`, cut, side });
    studio.mesh(flat(BX.w, BX.d, [0, -s, 0], [BX.x, 0, BX.z]), m('face', 'edge = -elCor(vec3(vOP.x, 0.0, vOP.z));'), g);
    studio.mesh(coreGeo(), m('liner', lower ? 'edge = 0.0005 - vOP.y;' : 'edge = vOP.y + 0.0005;', THREE.BackSide), g);
    studio.mesh(merge([flat(BX.w, BX.h, [0, 0, 1], [BX.x, (s * BX.h) / 2, BX.z + BX.d / 2]), flat(BX.w, BX.h, [0, 0, -1], [BX.x, (s * BX.h) / 2, BX.z - BX.d / 2]), flat(BX.d, BX.h, [1, 0, 0], [BX.x + BX.w / 2, (s * BX.h) / 2, BX.z]), flat(BX.d, BX.h, [-1, 0, 0], [BX.x - BX.w / 2, (s * BX.h) / 2, BX.z]), flat(BX.w, BX.d, [0, s, 0], [BX.x, s * BX.h, BX.z])]), m('side', 'edge = 1.0;'), g);
    studio.mesh(merge([-1, 1].flatMap((i) => [-1, 1].map((j) => cyl(0.06, 0.3, BX.x + i * 1.36, lower ? 0.0 : 0.3, BX.z + j * 1.36, 'y', 20)))), bright, g);
    return g;
  };
  half(true);
  const boxTop = half(false);

  // ═════════════ shakeout ═════════════
  const shake = group();
  const grate = group(shake);
  const GY = -1.24;
  studio.mesh(merge([...Array.from({ length: 13 }, (_, i) => box(0.13, 0.3, 7.4, -3.6 + i * 0.6, GY - 0.15, 0, 0.02)), ...[-2.6, 0, 2.6].map((z) => box(7.6, 0.2, 0.14, 0, GY - 0.4, z, 0.02))]), iron, grate);
  studio.mesh(merge([rect(3.8, 3.7, 6, GY - 0.12, GY - 0.02, 0.1)]), dark, shake);
  studio.mesh(flat(9, 9, [0, 1, 0], [0, GY - 3.4, 0]), dark, shake, { cast: false });
  const rough = group(shake);
  const cutEdge: Uniforms = { uKeep: { value: 0 } };
  /** Casting with everything attached, as it comes out of the sand. */
  const rawParts = (parent: G, k: string, gates: { risers: (THREE.Group | null)[]; run: THREE.Group } | null) => {
    studio.mesh(castingGeo(), skin(`raw-${k}`, { cut: 'edge = 0.004 - elGate(vOP);' }), parent);
    const m = skin(`gate-${k}`, { cut: 'edge = 0.004 - elOut(vOP);' });
    RISERS.forEach((q, i) => {
      const top = FULL_Y - 0.1;
      const pipe = tube([[top, RISER.r], [top - 0.02, RISER.r * 0.82], [top - 0.1, RISER.r * 0.5], [top - 0.42, 0]], upright(q.x, q.z), { seg: 56, step: 0.05 });
      studio.mesh(riserGeo(q, RISER.y0, gates ? CUT_Y - 0.02 : top, Boolean(gates)), m, parent);
      if (!gates) studio.mesh(pipe, m, parent);
      const loose = gates?.risers[i];
      if (loose) { studio.mesh(riserGeo(q, CUT_Y + 0.02, top, false), m, loose); studio.mesh(pipe, m, loose); }
    });
    const run = gates ? gates.run : parent;
    studio.mesh(merge([sprueGeo(FULL_Y - 0.02, true)]), m, run);
    const half2 = skin(`run-${k}`, { cut: 'edge = min(0.001 - vOP.y, 0.004 - elOut(vOP));' });
    studio.mesh(runnerGeo(), half2, run);
    studio.mesh(wellGeo(), half2, run);
    studio.mesh(flat(2.2, 1.4, [0, 1, 0], [1.1, 0, 0.85]), skin(`runtop-${k}`, { cut: 'edge = min(elRun(vec3(vOP.x, 0.0, vOP.z)), 0.004 - elOut(vec3(vOP.x, 0.0, vOP.z)));' }), run);
  };
  rawParts(rough, 'shake', null);
  rough.position.y = 0;
  const shakeFlask = group(shake);
  studio.mesh(merge([flaskGeo(-BOX.drag, 0, BOX.hx, BOX.hz), flaskGeo(0, BOX.cope, BOX.hx, BOX.hz)]), flaskMat, shakeFlask);
  // the block of sand cracks into cells, every cell gives way when the lumps behind it start to fall
  const FALL = (out: string, up: string) => `${SHAKE.start.toFixed(2)} + 1.9 * (0.55 * (1.0 - ${out}) + 0.45 * ${up})`;
  const blockU: Uniforms = { uCrack: { value: 0 }, uT: studio.time };
  const block = group(shake);
  // walls of the open holes above the metal
  const openings = [
    ...RISERS.map((q) => tube([[BOX.cope - 0.012, RISER.r + 0.003], [1.1, RISER.r + 0.003]], upright(q.x, q.z), { seg: 56, step: 0.1 })),
    tube([[BOX.cope - 0.012, SPRUE.rCup], [SPRUE.yCup, SPRUE.r1 + 0.003], [1.1, SPRUE.r1 + 0.003]], upright(SPRUE.x, SPRUE.z), { seg: 56, step: 0.1 }),
  ];
  studio.mesh(merge([box(2 * BOX.hx, BOX.cope + BOX.drag, 2 * BOX.hz, 0, (BOX.cope - BOX.drag) / 2, 0, 0.04), ...openings]), studio.textured('sand', {
    tint: SAND, scale: 0.42, bump: 1.1, key: 'block', uniforms: blockU,
    cut: `vec4 ce = cells(vOP * 2.6 + 0.35 * (fbm3(vOP * 4.0) - 0.5)); vec3 cc = ce.yzw / 2.6; float o = max(abs(cc.x) / ${BOX.hx.toFixed(2)}, abs(cc.z) / ${BOX.hz.toFixed(2)});
      float at = ${FALL('min(o, 1.0)', `((cc.y + ${BOX.drag.toFixed(2)}) / 2.95)`)} + 0.7 * fh(floor(cc * 31.0));
      edge = uT > at ? -1.0 : min(ce.x - uCrack * (0.015 + 0.09 * fbm3(vOP * 3.0)), vOP.y > ${(BOX.cope - 0.01).toFixed(3)} ? min(elSprD(vOP.xz) - ${SPRUE.rCup.toFixed(3)}, -elRis(vOP)) : 1.0);`,
    after: 'diffuseColor.rgb *= 0.82 + 0.36 * fbm3(vOP * 1.9); vec4 ck = cells(vOP * 2.6 + 0.35 * (fbm3(vOP * 4.0) - 0.5)); diffuseColor.rgb *= 1.0 - 0.6 * uCrack * smoothstep(0.16, 0.0, ck.x);',
  }), block);
  // lumps of the broken mold on a jittered grid
  const lumps = (() => {
    const r = rng(17);
    const list: { p: V3; s: number; core: boolean; at: number; v: V3; rot: V3; ax: THREE.Vector3 }[] = [];
    const d = 0.3;
    for (let x = -BOX.hx + d / 2; x < BOX.hx; x += d) for (let y = -BOX.drag + d / 2; y < BOX.cope; y += d) for (let z = -BOX.hz + d / 2; z < BOX.hz; z += d) {
      const q: [number, number, number] = [x + (r() - 0.5) * 0.12, y + (r() - 0.5) * 0.1, z + (r() - 0.5) * 0.12];
      const keep = (v: number, h: number) => Math.max(-h + 0.17, Math.min(h - 0.17, v)); // inside the block
      q[0] = keep(q[0], BOX.hx);
      q[2] = keep(q[2], BOX.hz);
      q[1] = Math.max(-BOX.drag + 0.17, Math.min(BOX.cope - 0.17, q[1]));
      if (inMetal(q[0], q[1], q[2]) > -0.06) continue;
      const out = Math.max(Math.abs(q[0]) / BOX.hx, Math.abs(q[2]) / BOX.hz);
      const a = Math.atan2(q[2], q[0]);
      list.push({ p: q, s: d * (0.62 + 0.38 * r()), core: false, at: SHAKE.start + 1.9 * (0.55 * (1 - out) + 0.45 * ((q[1] + BOX.drag) / 2.95)) + r() * 0.7, v: [Math.cos(a) * (0.4 + r()), 0.5 * r(), Math.sin(a) * (0.4 + r())], rot: [r() * 6, r() * 6, r() * 6], ax: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize() });
    }
    return list;
  })();
  const lumpGeo = (() => {
    const g = new THREE.IcosahedronGeometry(0.62, 3);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = v.clone().normalize();
      const k = 1 + 0.2 * Math.sin(n.x * 3.1 + 1) * Math.sin(n.y * 2.7 + 2) + 0.09 * Math.sin(n.z * 5 + n.x * 2) + 0.03 * Math.sin(n.y * 13) * Math.sin(n.x * 11);
      p.setXYZ(i, n.x * 0.62 * k, n.y * 0.62 * k, n.z * 0.62 * k);
    }
    g.computeVertexNormals();
    return g;
  })();
  const lumpMat = studio.textured('sand', { tint: SAND, scale: 0.9, bump: 1.2, key: 'lump', after: 'diffuseColor.rgb *= 0.7 + 0.5 * fbm3(vOP * 2.0);' });
  const lumpMesh = new THREE.InstancedMesh(lumpGeo, lumpMat, lumps.length);
  lumpMesh.castShadow = lumpMesh.receiveShadow = true;
  lumpMesh.frustumCulled = false;
  shake.add(lumpMesh);
  const crumbs = new Sparks(studio, { n: 2600, at: [0, 0.1, 0], dir: [0, -0.3, 0], spread: 1.2, speed: [0.5, 5], g: 40, life: 0.9, width: 0.022, streak: 0.004, jitter: [2.2, 1.3, 1.8], window: [SHAKE.start, SHAKE.start + 3.1], grain: '#8d785f', drag: 0.2 }, 81);
  const shakeDust = new Puffs(studio, { n: 46, at: [0, -0.7, 0], jitter: [2.2, 0.6, 1.8], kind: 'smoke', rise: 0.7, drift: [0.15, 0, 0.1], size: [0.5, 2], life: 2.6, window: [SHAKE.start, SHAKE.start + 3.6], color: '#8b7a66', strength: 0.2 }, 83);
  const coreFall = new Sparks(studio, { n: 900, at: [XA, -0.05, -1], dir: [0, -0.2, -1], spread: 0.4, speed: [0.6, 2.4], g: 40, life: 0.6, width: 0.02, streak: 0.004, jitter: [0.2, 0.12, 0.05], window: [SHAKE.start + 2, SHAKE.end - 0.4], grain: '#cfae78', drag: 0.2 }, 85);
  const coreFall2 = new Sparks(studio, { n: 900, at: [-1.05, -0.05, ZB], dir: [-1, -0.2, 0], spread: 0.4, speed: [0.6, 2.4], g: 40, life: 0.6, width: 0.02, streak: 0.004, jitter: [0.05, 0.12, 0.2], window: [SHAKE.start + 1.8, SHAKE.end - 0.4], grain: '#cfae78', drag: 0.2 }, 87);

  // ═════════════ cutting off ═════════════
  const cut = group();
  studio.mesh(merge([box(7, 0.16, 4.6, 0, -0.78, 0, 0.03), ...[-1, 1].map((i) => box(0.2, 0.6, 4.2, i * 3, -1.1, 0, 0.03))]), iron, cut);
  const loose = [group(cut), group(cut)];
  const looseRun = group(cut);
  const cutBody = group(cut);
  rawParts(cutBody, 'cut', { risers: loose, run: looseRun });
  const fresh = studio.steel('#d6d9dd', { metal: 1, rough: 0.35, wear: 0.05, key: 'fresh', after: 'diffuseColor.rgb *= 0.9 + 0.1 * sin((vOP.x + 0.3 * vOP.z) * 260.0); ', uniforms: cutEdge });
  const faces = RISERS.map((q) => {
    const r = RISER.rn + ((RISER.r - RISER.rn) * (CUT_Y - RISER.y1)) / (RISER.y2 - RISER.y1);
    const f = studio.mesh(merge([cyl(r, 0.004, q.x, CUT_Y - 0.016, q.z, 'y', 48)]), fresh, cutBody, { cast: false });
    return f;
  });
  const wheel = group(cut);
  const wheelSpin = group(wheel);
  studio.mesh(merge([cyl(0.9, 0.035, 0, 0, 0, 'y', 72), cyl(0.2, 0.09, 0, 0, 0, 'y', 40)]), studio.steel('#4a4440', { metal: 0.1, rough: 0.9, wear: 0.4, key: 'wheel', after: 'float wr = length(vOP.xz); diffuseColor.rgb *= 0.8 + 0.3 * fn3(vec3(vOP.xz * 24.0, 1.0)); glowing += vec3(1.0, 0.35, 0.08) * 0.9 * smoothstep(0.80, 0.9, wr) * uEdge;', uniforms: { uEdge: { value: 0 } } }), wheelSpin);
  studio.mesh(merge([
    cyl(0.16, 0.5, 0, 0.34, 0), cyl(0.26, 0.9, 0, 0.9, 0), box(2.6, 0.3, 0.34, 1.3, 1.2, 0, 0.06),
  ]), yellow, wheel);
  studio.mesh(tube([[-0.1, 0.98], [0.1, 0.98], [0.1, 0.12], [0.12, 0.12], [0.12, 1.02], [-0.1, 1.02], [-0.1, 0.98]], upright(), { seg: 40, from: -PI * 0.52, to: PI * 0.42 }), studio.steel('#3a3d42', { metal: 0.6, rough: 0.6, wear: 0.5, side: THREE.DoubleSide, key: 'guard' }), wheel);
  const cutSparks = [0, 1].map((i) => {
    const w: [number, number] = i ? [92.95, 93.95] : [90.95, 92.25];
    const q = RISERS[i];
    return [
      new Sparks(studio, { n: 900, at: [q.x + 0.05, CUT_Y, q.z + 0.1], dir: [i ? -0.75 : -0.45, 0.1, 1], spread: 0.16, speed: [9, 26], g: 30, life: 0.65, width: 0.0065, streak: 0.02, jitter: [0.07, 0.01, 0.07], window: w, floor: -0.69 }, 91 + i),
      new Sparks(studio, { n: 220, at: [q.x + 0.05, CUT_Y, q.z], dir: [0.1, 0.35, 1], spread: 0.7, speed: [4, 18], g: 36, life: 0.8, width: 0.006, streak: 0.018, jitter: [0.06, 0.01, 0.06], window: w, floor: -0.69 }, 95 + i),
    ];
  });

  // ───────────── hoist: yoke that carries the flasks ─────────────
  const yoke = group();
  const YX = BOX.hx + 0.42;
  studio.mesh(merge([
    ...[-1, 1].flatMap((s) => [box(0.09, 2.7, 0.3, s * YX, 1.2, 0, 0.02), cyl(0.21, 0.1, s * YX, 0, 0, 'x')]), box(2 * YX + 0.3, 0.26, 0.26, 0, 2.6, 0, 0.03), box(0.5, 0.36, 0.36, 0, 2.85, 0, 0.05), cyl(0.05, 9, 0, 7.4, 0.08), cyl(0.05, 9, 0, 7.4, -0.08),
  ]), yellow, yoke);

  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const V = new THREE.Vector3();
  const S = new THREE.Vector3();
  const base = scene.environmentIntensity;

  // ═════════════ state at the time t ═════════════
  const hallLight = (t: number, p: Pose) => {
    const h = p.hall;
    const cx = t >= 32.5 && t < 36 ? COPE_AT.x : t >= 6.5 && t < 14 ? 3 : 0;
    const wide = t >= 6.5 && t < 14;
    key.position.set(cx - 5.2, 8.6 - 2.4 * (t < 36 ? ease(t, 34.2, 35.5) : 0), -6.2 + 13 * (t < 36 ? ease(t, 34.2, 35.5) : 0));
    key.target.position.set(cx, -0.3, 0);
    key.angle = wide ? 0.62 : 0.4;
    key.intensity = 230 * h;
    rim.position.set(cx + 6.5, 3.8, -5.5);
    rim.target.position.set(cx, 0, 0);
    rim.intensity = 90 * h + 14;
    fill.position.set(cx - 2.5, 4, 8);
    fill.target.position.set(cx, 0, 0);
    fill.intensity = 0.95 * h;
    if (t >= 75.2 && t < 82) { fill.position.set(-8, 3, 2.2); fill.intensity = 1.2; }
    scene.environmentIntensity = base * mix(0.16, 1, h);
    scene.backgroundIntensity = mix(0.02, 0.12, h);
    shaft.mesh.position.x = -2.65 + cx;
    shaft.u.uStr.value = 0.05 * h;
  };

  const update = (t: number, turn = { az: 0, el: 0, zoom: 1 }) => {
    const p = pose(t);
    studio.time.value = t;
    const { sets } = p;
    hero.visible = sets.hero;
    mold.visible = sets.mold;
    boxSet.visible = sets.box;
    shake.visible = sets.shake;
    cut.visible = sets.cut;
    floor.visible = !sets.shake;
    hallLight(t, p);

    // finished part
    if (sets.hero) {
      heroTurn.rotation.y = t < 10 ? 0.5 + t * 0.09 : 0.5 + (t - DURATION) * 0.16;
      skinU.uHot.value = 20;
      skinU.uBlast.value = t < 10 ? 1 : p.finish.blast;
      skinU.uMach.value = t < 10 ? 1 : p.finish.machined;
      boltWalls.visible = (skinU.uMach.value as number) > 0.5;
    }
    const blasting = t > 94 && sets.hero;
    blastJet.mesh.visible = blastDust.mesh.visible = blasting;

    // pattern, drag, cope
    const early = t < 40;
    const splitting = t < 14;
    if (sets.mold) {
      const inv = p.roll;
      drag.position.set(0, -0.6 + p.rollLift + 0.6 * Math.cos(inv), 0.6 * Math.sin(inv));
      drag.rotation.x = inv;
      dragFlask.position.y = -p.flaskDrop;
      dragFlask.visible = t >= 14;
      const filled = t >= 15.9;
      dragHeap.mesh.visible = filled;
      dragSand.visible = t >= 23;
      const u = dragHeap.u;
      u.uFill.value = p.sand.fill;
      u.uMound.value = p.sand.mound;
      u.uRough.value = p.sand.rough;
      u.uStrike.value = t >= 25.6 ? 9 : t >= 23.4 ? p.sand.strike : -9;
      u.uHeap.value = p.sand.strike > -2.6 && t < 25.6 ? 1 - 0.5 * lin(t, 24.8, 25.5) : 0;
      u.uChute.value = p.sand.chuteX;
      u.uDent.value = p.sand.ram;
      const ram = (i: number): V3 => {
        const a = (t - 19.3) * (1.5 + i * 0.25) + i * 2.2;
        return [(i ? 1.15 : -1.15) + 0.95 * Math.sin(a), Math.max(0, Math.sin((t * 3.6 + i * 0.5) * 2 * PI)) * 0.26, 1.25 * Math.cos(a * 0.73 + i)];
      };
      rammers.forEach(({ g }, i) => {
        const [x, y, z] = ram(i);
        g.visible = t > 19.1 && t < 23.4;
        g.position.set(x, -1.2 + p.sand.fill - 0.04 + y * p.sand.ram + 3.4 * (1 - p.rammers), z);
        (u[i ? 'uR2' : 'uR1'].value as THREE.Vector3).set(x, 0, -z);
      });
      strike.visible = t > 23 && t < 26;
      strike.position.set(p.sand.strike, 0.0 + 0.004 + 2 * (1 - ease(t, 23, 23.4)) + 2 * ease(t, 25.5, 25.95), 0);
      strike.rotation.z = -0.12;
      const chuteY = 1.15 + 2.6 * (1 - p.chute);
      chute.visible = t > 14.8 && t < 20.4;
      chute.position.set(p.sand.chuteX, chuteY, 0);
      const pouring = t >= 15.85 && t < 19.5;
      sandStream.visible = pouring;
      sandStream.position.set(p.sand.chuteX, chuteY + 0.1, 0);
      (grainFall.u.uO.value as THREE.Vector3).set(p.sand.chuteX, chuteY, 0);
      grainFall.mesh.visible = pouring || (t < 20 && t > 15.8);
      grainFall.u.uFloor.value = -1.2 + p.sand.fill + p.sand.mound * 0.7;
      (sandDust.u.uO.value as THREE.Vector3).set(p.sand.chuteX, -0.9 + p.sand.fill, 0);
      sandDust.mesh.visible = t > 16 && t < 21.5;

      dragPlate.position.set(7 * p.drawAway, p.draw + 1.2 * p.drawAway, 0);
      dragPlate.visible = t < 32.6;
      boardMesh.visible = t > 26;
      boardMesh.position.set(t < 28 ? 6 * (1 - ease(t, 26.4, 27.9)) : 0, 0, 0);

      // pattern halves: together in the middle, then onto their plates
      const s = p.split;
      const arcY = 1.25 * Math.sin(PI * Math.min(1, s)) * 0.6;
      const mid = COPE_AT.x / 2;
      if (splitting) {
        // world pose of the drag half: turns over on the way
        const a = PI * p.splitTurn;
        const [wx, wy, wz] = [mix(mid, 0, s), mix(0.75, -1.2, s) + arcY, mix(-0.3, 0, s)];
        M.makeRotationX(a).setPosition(wx, wy, wz);
        drag.updateMatrix();
        dragPattern.matrixAutoUpdate = false;
        dragPattern.matrix.copy(M).premultiply(drag.matrix.clone().invert());
        copePattern.position.set(mix(mid - COPE_AT.x, 0, s), mix(0.75 + 1.2, 0, s) + arcY + 0.0, mix(-0.3 - COPE_AT.z, 0, s));
      } else {
        dragPattern.matrixAutoUpdate = true;
        dragPattern.position.set(0, 0, 0);
        dragPattern.rotation.set(0, 0, 0);
        dragPattern.updateMatrix();
        copePattern.position.set(0, 0, 0);
      }
      gatePattern.visible = t > 12.6;
      gatePattern.position.y = -1.6 * (1 - ease(t, 12.4, 13.5));
      dragPlateMesh.visible = true;

      copePlate.visible = early;
      copePlate.position.set(COPE_AT.x, -1.2, COPE_AT.z);
      const atStation = p.copeWay === 0;
      cope.visible = t >= 14.2 && (atStation || t >= 44.2);
      {
        const [a, hc] = [p.copeTilt, BOX.cope / 2]; // turns about its trunnions
        const [x, y, z] = atStation ? [COPE_AT.x, -1.2 + p.copeLift, COPE_AT.z] : [0, p.copeHang, 0];
        cope.position.set(x, y + hc - hc * Math.cos(a), z - hc * Math.sin(a));
        cope.rotation.x = a;
      }
      const ready = t >= 26;
      copeSand.visible = ready && !(t >= 50 && p.scan <= 0.004);
      copeHeap.mesh.visible = ready && (clip.uClipY.value as number) > 0;
      copeHeap.u.uFill.value = BOX.cope;
      copeHeap.u.uStrike.value = 9;
      inserts.visible = ready && t < 34.6;
      insertSprue.position.y = p.pins * 1.0;
      insertRisers.forEach((g, i) => { g.position.y = 2.3 * ease(t, 32.8 + i * 0.15, 33.95 + i * 0.15); });
      closingPins.visible = t > 40 && p.cutX < -5;

      // cut through the cope and the vertical section
      const slicing = t >= 50 && p.scan < 3;
      clip.uClipY.value = slicing ? Math.max(p.scan, 0.012) : 9;
      clip.uClipX.value = p.cutX;
      clip.uScan.value = slicing ? 1 - ease(t, 52.2, 53.2) : 0;
      copeCap.visible = slicing && p.scan > 0.004;
      copeBody.visible = !slicing || p.scan > 0.004;
      copeCap.position.y = Math.max(0.002, Math.min(p.scan, BOX.cope - 0.001));
      if (p.scan >= BOX.cope) copeCap.visible = false;
      ghost.visible = slicing;
      ghostU.uGhost.value = 1;
      edgeMat.opacity = 0.34 * ease(t, 50, 51);
      secX.visible = p.cutX > -5;
      secX.position.x = p.cutX;
      weights.visible = t >= 47.1 && !(slicing && p.scan < BOX.cope + 0.1) && !secX.visible;
      weights.position.y = BOX.cope + 0.21 + 3.4 * p.weights;

      // metal
      const metal = t >= STREAM[0];
      melt.visible = metal;
      meltU.uCup.value = p.melt.cup;
      meltU.uSprueY.value = t < 58.5 ? 1.2 : p.melt.sprue;
      meltU.uRunner.value = p.melt.runner;
      if (t < FILL[0]) levelRow.fill(-9); else levelsAt(lin(t, FILL[0], FILL[1]), levelRow);
      levelTex.needsUpdate = true;
      levelTop.visible = t >= FILL[0] && p.cutM > FULL_Y && !secX.visible;
      if (levelTop.visible) surface.set(levelRow, t);
      meltU.uFront.value = p.front;
      meltU.uSink.value = p.sink;
      meltU.uTemp.value = p.melt.temp - 60 * lin(t, 68, 81);
      meltU.uSkin.value = t < 68 ? p.melt.temp : secX.visible ? 780 : mix(p.melt.temp, 1050, ease(t, 68.4, 70.6));
      cutU.uCutM.value = p.cutM;
      cutU.uHotCore.value = secX.visible ? 0.5 : 0;
      cupTop.position.y = p.melt.cup;
      cupTop.visible = p.cutM > p.melt.cup;
      runTop.visible = p.melt.runner > 0;
      gateFall.visible = t > 60 && (t < FILL[0] || levelAlong(levelRow, GATE_S) < -0.05);

      const sliced = p.cutM < FULL_Y;
      metalCapY.visible = sliced && p.cutM < p.melt.level;
      metalCapY.position.y = p.cutM + 0.001;
      sprueCapY.visible = sliced;
      sprueCapY.position.y = p.cutM + 0.002;
      coreCapY.visible = p.cutM < E.rc;
      coreCapY.position.y = p.cutM + 0.001;

      // ladle and stream
      const th = (p.ladle.tilt * PI) / 180;
      ladle.visible = t > 53.4 && t < 69.5;
      const away = p.ladle.way;
      const lx = -(LADLE.r1 + LADLE.lip) + 0.03;
      const ly = LADLE.h - 0.05;
      const [c, sn] = [Math.cos(th), Math.sin(th)];
      const ox = LIP[0] + 5.5 * away - (c * lx - sn * ly);
      const oy = LIP[1] + 0.7 * away - (sn * lx + c * ly);
      ladleBody.position.set(ox, oy, LIP[2]);
      ladleBody.rotation.z = th;
      bail.position.set(ox - sn * YT, oy + c * YT, LIP[2]);
      const levelW = Math.min(LIP[1] + 0.7 * away - (t < STREAM[1] + 0.05 ? 0.05 : 0.05 + 0.35 * lin(t, STREAM[1], STREAM[1] + 0.6)), oy + 1.38);
      bath.visible = ladle.visible;
      bath.position.set(ox + 0.4 * lx, levelW, LIP[2]);
      (bathU.uLoc0.value as THREE.Vector3).set(0.4 * lx, levelW - oy, 0);
      (bathU.uLocX.value as THREE.Vector3).set(c, sn, 0);
      (bathU.uLocY.value as THREE.Vector3).set(-sn, c, 0);
      stream.visible = t >= STREAM[0] && t < STREAM[1] + 0.4;
      streamU.uHead.value = t - STREAM[0];
      streamU.uTail.value = t > STREAM[1] ? t - STREAM[1] : -1;
    }
    const pourOn = sets.mold && t >= STREAM[0] && t < 70;
    boil.mesh.visible = boilBig.mesh.visible = cupFlames.mesh.visible = pourSmoke.mesh.visible = pourOn;
    riserFlames.forEach((f) => { f.mesh.visible = pourOn; });
    if (!sets.mold || t < 14) { grainFall.mesh.visible = sandDust.mesh.visible = false; }

    const flick = 1 + 0.08 * Math.sin(t * 31) + 0.05 * Math.sin(t * 47 + 1);
    const pour = ease(t, STREAM[0], STREAM[0] + 0.3) * (1 - ease(t, STREAM[1], STREAM[1] + 0.7));
    pourLight.position.set(SPRUE.x - 0.3, 2.45, SPRUE.z + 0.35);
    pourLight.intensity = sets.mold ? (20 * pour + (ladle.visible ? 5 : 0)) * flick : 0;
    meltLight.position.set(0.1, 1.15, 0.1);
    meltLight.intensity = sets.mold ? 8 * lin(t, 60.3, 63) * (1 - 0.75 * lin(t, 70, 76)) * flick * (secX.visible ? 0 : 1) : 0;

    // core
    coreRoot.visible = sets.box || (sets.mold && t >= 39.6);
    if (sets.box) {
      coreRoot.position.set(boxSet.position.x, boxSet.position.y + 1.15 * p.boxCore, boxSet.position.z);
      coreRoot.rotation.set(0, 0.35 * p.boxCore, 0);
      boxTop.position.set(-1.0 * p.boxOpen, 2.1 * p.boxOpen, -1.6 * p.boxOpen);
      boxTop.rotation.set(-0.75 * p.boxOpen, 0, 0);
      benchMesh.visible = true;
      cutU.uCutM.value = 9;
    } else {
      coreRoot.position.set(0, t < 44 ? p.coreLift : 0, 0);
      coreRoot.rotation.set(0, 0, 0);
    }

    // hoist
    const yokeOn = sets.mold && ((t > 25.9 && t < 30) || (t > 33.4 && t < 36) || (t > 44 && t < 48.4));
    yoke.visible = yokeOn;
    if (yokeOn) {
      if (t < 30) yoke.position.set(0, -0.6 + p.rollLift + 5 * (1 - ease(t, 25.7, 26.2)) + 5 * ease(t, 29.1, 29.8), 0);
      else if (t < 36) yoke.position.set(COPE_AT.x, -1.2 + p.copeLift + BOX.cope / 2 + 5 * (1 - ease(t, 33.2, 33.9)), COPE_AT.z);
      else yoke.position.set(0, p.copeHang + BOX.cope / 2 + 5 * ease(t, 47.1, 48.2), 0);
    }

    // shakeout
    crumbs.mesh.visible = shakeDust.mesh.visible = coreFall.mesh.visible = coreFall2.mesh.visible = sets.shake;
    if (sets.shake) {
      clip.uClipY.value = 9;
      clip.uClipX.value = -9;
      const a = p.shake.amp * 0.02;
      const [jx, jy] = [a * Math.sin(t * 71), a * Math.sin(t * 93 + 1)];
      grate.position.set(jx, jy, 0);
      const settle = 0.5 * GRAV * Math.max(0, t - SHAKE.start - 2.2) ** 2;
      const drop = Math.min(settle, -0.0 + (0 - (GY + FL.r)) * 1);
      rough.position.set(jx, jy - Math.max(0, drop), 0);
      shakeFlask.position.set(jx, 5.6 * p.shake.open + jy, 0);
      shakeFlask.visible = p.shake.open < 0.99;
      skinU.uHot.value = p.shake.temp;
      skinU.uBlast.value = 0;
      skinU.uMach.value = 0;
      meltLight.position.set(0.2, 0.9, 0.2);
      meltLight.intensity = 7 * lin(t, SHAKE.start + 1, SHAKE.start + 2.4) * (1 - 0.6 * lin(t, 86, 90));
      block.position.set(jx, jy, 0);
      block.visible = t < SHAKE.start + 2.8;
      blockU.uCrack.value = ease(t, SHAKE.start - 0.7, SHAKE.start + 0.8);
      lumpMesh.visible = t > SHAKE.start - 0.6;
      lumps.forEach((l, i) => {
        const tau = Math.max(0, t - l.at);
        const y = l.p[1] - 0.5 * GRAV * tau * tau + l.v[1] * tau;
        const gone = y < GY - 3;
        V.set(l.p[0] + l.v[0] * tau * 1.6 + jx, y + jy, l.p[2] + l.v[2] * tau * 1.6);
        Q.setFromEuler(new THREE.Euler(...l.rot)).premultiply(new THREE.Quaternion().setFromAxisAngle(l.ax, tau * 5));
        const s = gone ? 0 : l.s * mix(0.8, 0.9, lin(tau, 0, 0.3)) * mix(1, 0.6, lin(-y, -(GY + 0.4), -(GY - 0.3)));
        lumpMesh.setMatrixAt(i, M.compose(V, Q, S.set(s, s, s)));
      });
      lumpMesh.instanceMatrix.needsUpdate = true;
    }

    // cutting off
    looseRun.position.set(4.2 * ease(t, 90.25, 91.5), 0.5 * ease(t, 90.1, 90.7), 1.2 * ease(t, 90.25, 91.5));
    looseRun.rotation.set(0, -0.5 * ease(t, 90.2, 91.4), 0);
    looseRun.visible = t < 91.5;
    cutSparks.flat().forEach((f) => { f.mesh.visible = sets.cut; });
    if (sets.cut) {
      skinU.uHot.value = 20;
      skinU.uBlast.value = 0;
      skinU.uMach.value = 0;
      const { cut1, cut2 } = p.finish;
      const tip = (g: G, q: { x: number; z: number }, t0: number, dx: number, dz: number) => {
        const tau = Math.max(0, t - t0);
        const a = Math.min(1.45, 2.2 * tau * tau);
        g.position.set(q.x + dx * a * 0.55, CUT_Y - (tau > 0 ? 0 : 0.042) - Math.min(1.25, 14 * Math.max(0, tau - 0.45) ** 2) * 1, q.z + dz * a * 0.55);
        g.rotation.set(dz * a, 0, -dx * a);
        g.children.forEach((m) => m.position.set(-q.x, -CUT_Y, -q.z));
        g.visible = true;
      };
      tip(loose[0], RISERS[0], 92.25, 0.6, -0.8);
      tip(loose[1], RISERS[1], 93.95, -0.8, 0.6);
      const first = t < 92.5;
      const q = RISERS[first ? 0 : 1];
      const go = first ? cut1 : cut2;
      const back = first ? ease(t, 92.3, 92.6) : 0;
      wheel.position.set(q.x + 0.95 + 0.62 * (1 - go) + 0.9 * back - (go > 0 ? 0 : 0), CUT_Y, q.z);
      wheel.position.x = q.x + mix(1.35, 0.72, go) + 0.9 * back;
      wheelSpin.rotation.y = -t * 61;
      faces[0].visible = t > 92.2;
      faces[1].visible = t > 93.9;
      const on = (t > 90.95 && t < 92.25) || (t > 92.95 && t < 93.95);
      pourLight.position.set(q.x, CUT_Y + 0.15, q.z + 0.35);
      pourLight.intensity = on ? 3 * flick : 0;
    }

    // camera
    const i = shotAt(SHOTS, t);
    const c = shotCam(SHOTS[i], t);
    const az = (c.az * PI) / 180 + turn.az;
    const el = Math.max(-0.35, Math.min(1.5, (c.el * PI) / 180 + turn.el));
    const d = c.d / turn.zoom;
    const quake = sets.shake ? p.shake.amp * 0.006 : 0;
    camera.fov = c.fov;
    camera.position.set(c.x + d * Math.sin(az) * Math.cos(el) + quake * Math.sin(t * 57), Math.max(FLOOR + 0.12, c.y + d * Math.sin(el)) + quake * Math.sin(t * 73), c.z + d * Math.cos(az) * Math.cos(el));
    camera.lookAt(c.x, c.y, c.z);
    camera.updateProjectionMatrix();
    studio.grade.fade = Math.max(dipAt(SHOTS, t), 1 - lin(t, 0, 0.6), lin(t, DURATION - 0.6, DURATION) * 0);
    studio.grade.bloom = mix(0.12, 0.26, p.glow);
    studio.grade.exposure = mix(1.02, 1, p.glow);
  };

  const L = (text: string, at: V3, side: 'l' | 'r'): FilmLabel => ({ text, at, side });
  /** Point of the finished part, wherever the turntable has carried it. */
  const onPart = (x: number, y: number, z: number): V3 => { const v = partAt.localToWorld(new THREE.Vector3(x, y, z)); return [v.x, v.y, v.z]; };
  const labels = (t: number): FilmLabel[] => {
    if (t > 1 && t < 6) return [L('Flange', onPart(-0.83, 0.62, ZB + 0.12), 'l'), L('Pipe bend', onPart(0.45, 0.3, 0.55), 'r')];
    if (t > 8.2 && t < 9.4) return [L('Pattern (wood)', [3.6, 0.95, 0.4], 'r')];
    if (t > 12.6 && t < 13.9) return [L('Drag pattern', [0.3, -0.8, 0], 'l'), L('Core print', [PRINT.b - 3.4, -0.95, -0.7], 'l'), L('Cope pattern', [COPE_AT.x + 0.3, -0.8, COPE_AT.z + 0.3], 'r')];
    if (t > 15 && t < 25.8) return [L('Flask', [-2.4, -0.6, 1.6], 'l'), ...(t < 19.4 ? [L('Green sand', [1.6, -1.2 + pose(t).sand.fill, 0.8], 'r')] : t < 22.8 ? [L('Rammer', [1.2, 1.2, 0], 'r')] : [L('Strike-off bar', [pose(t).sand.strike, 0.2, 1.6], 'r')])];
    if (t > 31.2 && t < 32.4) return [L('Mold cavity', [0.4, -0.2, 0.4], 'l'), L('Runner', [1.1, -0.1, 0.8], 'r')];
    if (t > 32.8 && t < 34) return [L('Sprue insert', [COPE_AT.x + SPRUE.x, 0.5 + insertSprue.position.y, COPE_AT.z + SPRUE.z], 'r'), L('Riser insert', [COPE_AT.x - 0.83, 0.4 + insertRisers[1].position.y, COPE_AT.z + ZB], 'l')];
    if (t > 35.2 && t < 35.95) return [L('Cavity in the cope', [COPE_AT.x + 0.3, 1.8, COPE_AT.z + 0.8], 'l')];
    if (t > 36.4 && t < 39.4) return [L('Core box', [-1.4, -0.9, 1.4], 'l'), ...(t > 37.4 ? [L('Core', [0.75, -0.4 + pose(t).boxCore, 0.5], 'r')] : [])];
    if (t > 40 && t < 43.9) return [L('Core', [0.7, 0.2 + pose(t).coreLift, 0.4], 'r'), L('Core print', [-1.35, 0, ZB], 'l')];
    if (t > 45 && t < 49) return [L('Cope', [-2.3, 0.9 + pose(t).copeHang, 1.2], 'l'), L('Drag', [-2.3, -0.6, 1.2], 'l'), ...(t > 47.8 ? [L('Weights', [1.5, 2, -1.4], 'r')] : [L('Closing pin', [2.68, 0.0 + pose(t).copeHang, 1.5], 'r')])];
    if (t > 52 && t < 53.9) return [L('Riser', [RISERS[1].x, 1.4, RISERS[1].z], 'l'), L('Core', [-0.05, 0.27, 0.6], 'l'), L('Cavity', [-0.55, 0, 1.05], 'l'), L('Pouring cup', [SPRUE.x + 0.3, 1.7, SPRUE.z], 'r'), L('Sprue', [SPRUE.x + 0.1, 0.7, SPRUE.z], 'r'), L('Runner', [1.15, 0, 0.88], 'r')];
    if (t > 55.6 && t < 58.3) return [L('Ladle', [3.3, 3, 1.1], 'r')];
    if (t > 60 && t < 68) return [L('Runner', [1.15, 0, 0.88], 'r'), ...(t > 65 ? [L('Riser', [RISERS[1].x, 1.3, RISERS[1].z], 'l')] : [L('Core', [-0.05, 0.27, 0.6], 'l')])];
    if (t > 71 && t < 75) return [L('Solid shell', [-0.1, 0, 1.08], 'l'), L('Flange (thick)', [XA - 0.45, 0, -0.7], 'l'), L('Liquid metal', [1.1, 0, 0.85], 'r')];
    if (t > 76.6 && t < 81.8) return [L('Riser', [-0.83, 1.2, ZB - 0.2], 'l'), L('Core', [-0.83, 0, ZB], 'l'), L('Flange', [-0.83, 0.1, ZB + 0.5], 'r'), ...(t > 79 ? [L('Shrinkage cavity', [-0.83, 1.25, ZB], 'r')] : [])];
    if (t > 87.4 && t < 89.8) return [L('Riser', [RISERS[0].x, 0.75, RISERS[0].z], 'l'), L('Sprue', [SPRUE.x, 0.4, SPRUE.z], 'r')];
    if (t > 99.4) return [L('Machined face', onPart(-0.94, 0.45, ZB), 'l'), L('Cast surface', onPart(0.45, 0.3, 0.55), 'r')];
    return [];
  };

  return { update, labels, dispose: () => { lumpMesh.dispose(); } };
}
const GRAV = 26;

export const SAND_CASTING: Film = { id: 'sand', title: 'Sand casting, start to finish', duration: DURATION, chapters: CHAPTERS, poster: 62.4, warm: [3, 11, 17, 21, 24.5, 31, 35.5, 38, 42, 48, 51, 57.5, 62, 67, 73, 79, 83.5, 85.8, 91.6, 96.2], create };
