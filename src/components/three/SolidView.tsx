import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Material } from '../../materials/materials';
import { creaseEdges, sameMesh, type Instance, type SolidPart, type SolidScene, type TriangleMesh, type Vec3 } from '../../core/solid3d';
import { arrowTag, extentPoints, fitCamera, layoutTags, occupancy, type PlacedTag, type Tag } from '../../core/solidView';
import { tr, useLang } from '../../i18n';
import { ContourBar } from '../svg/ContourBar';
import { Hud, StageStrip } from '../svg/SceneView';
import { roleMaterial, SEE_THROUGH, ViewStudio } from './look';

export type CamPreset = 'iso' | 'front' | 'right';

/** View directions: from the part towards the camera. */
const PRESET_DIR: Record<CamPreset, Vec3> = {
  iso: { x: 0.66, y: 0.5, z: 0.74 },
  front: { x: 0, y: 0.08, z: 1 },
  right: { x: 1, y: 0.12, z: 0.08 },
};

function isDarkRendered(): boolean {
  if (typeof document === 'undefined') return false;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content ?? 'light dark';
  if (meta === 'dark') return true;
  if (meta === 'light') return false;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

function buildBufferGeometry(part: SolidPart): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(part.mesh.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(part.mesh.normals, 3));
  if (part.mesh.colors) {
    g.setAttribute('color', new THREE.BufferAttribute(part.mesh.colors, 3));
  }
  g.setIndex(new THREE.BufferAttribute(part.mesh.indices, 1));
  return g;
}

function makeClipPlanes(clipBox?: { min: Vec3; max: Vec3 }): THREE.Plane[] | undefined {
  if (!clipBox) return undefined;
  return [
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -clipBox.min.x),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), clipBox.max.x),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -clipBox.min.y),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), clipBox.max.y),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -clipBox.min.z),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), clipBox.max.z),
  ];
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
/** Places every copy of a small body. */
function placeInstances(mesh: THREE.InstancedMesh, list: readonly Instance[]) {
  const [m, q, at, size, dir] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  list.forEach((i, k) => {
    const s = i.s ?? 1;
    if (i.dir) q.setFromUnitVectors(X_AXIS, dir.set(i.dir.x, i.dir.y, i.dir.z).normalize());
    else q.identity();
    mesh.setMatrixAt(k, m.compose(at.set(i.at.x, i.at.y, i.at.z), q, size.set(s * (i.l ?? 1), s, s)));
  });
  mesh.count = list.length;
  mesh.instanceMatrix.needsUpdate = true;
}

/** Frees the meshes of a group; `materials` = false for parts, whose materials are shared and stay. */
function disposeGroup(group: THREE.Group, materials = true) {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if ((obj as THREE.InstancedMesh).isInstancedMesh) (obj as THREE.InstancedMesh).dispose();
    const m = materials ? mesh.material : undefined;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else if (m) m.dispose();
  });
  group.clear();
}

export interface SolidViewProps {
  sceneKey: string;
  scene: SolidScene;
  /** Outermost points of the whole animation (see `extentPoints`): the camera shows all of them. */
  extent?: readonly Vec3[];
  preset?: CamPreset;
  material: Material;
  /** False: the operation has no material to choose, so none is named. */
  named?: boolean;
  progress: number;
  cutaway: boolean;
  onToggleCutaway: () => void;
  strain: boolean;
  onToggleStrain: () => void;
  /** False: the picture without any text on it. */
  labels?: boolean;
}

export default function SolidView({
  sceneKey,
  scene,
  extent,
  preset: firstPreset = 'iso',
  material: chosen,
  named = true,
  progress,
  cutaway,
  onToggleCutaway,
  strain,
  onToggleStrain,
  labels = true,
}: SolidViewProps) {
  const material = scene.stock ?? chosen;
  const lang = useLang();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dark, setDark] = useState(isDarkRendered);
  const [webglError, setWebglError] = useState<string | undefined>(undefined);
  const [tags, setTags] = useState<PlacedTag[]>([]);

  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene3d: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    content: THREE.Group;
    arrows: THREE.Group;
    studio: ViewStudio;
  } | null>(null);

  /** Parts on the GPU by id, with the mesh they were made from. */
  const partsRef = useRef(new Map<string, { key: string; mesh: TriangleMesh; group: THREE.Group }>());
  /** Materials by look: kept while the parts change shape, so that nothing is compiled during the animation. */
  const matsRef = useRef(new Map<string, THREE.Material>());

  const lookRef = useRef('');

  const sceneDataRef = useRef(scene);
  sceneDataRef.current = scene;
  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  const placesRef = useRef<ReadonlyMap<string, PlacedTag>>(new Map());
  const hopsRef = useRef(new Map<string, number>());
  const extentRef = useRef(extent);
  extentRef.current = extent;
  /** Direction of the last preset; `moved` = the user has turned or zoomed the view since then. */
  const presetRef = useRef<CamPreset>(firstPreset);
  const movedRef = useRef(false);

  const projectLabels = useCallback(() => {
    const ctx = threeRef.current;
    const wrap = wrapRef.current;
    if (!ctx || !wrap) return;
    if (!labelsRef.current) {
      setTags([]);
      return;
    }
    const rect = wrap.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const s = sceneDataRef.current;
    const next: Tag[] = [];
    const project = (at: Vec3) => {
      const v = new THREE.Vector3(at.x, at.y, at.z).project(ctx.camera);
      return { x: (v.x * 0.5 + 0.5) * rect.width, y: (-v.y * 0.5 + 0.5) * rect.height, behind: v.z < -1 || v.z > 1 };
    };
    const inside = (q: { x: number; y: number; behind: boolean }) => !q.behind && q.x >= 0 && q.x <= rect.width && q.y >= 0 && q.y <= rect.height;

    s.labels?.forEach((l, i) => {
      const q = project(l.at);
      if (inside(q)) next.push({ key: `l-${i}`, x: q.x, y: q.y, text: tr(l.text), tone: l.tone ?? 'part' });
    });
    s.vectors?.forEach((vec, i) => {
      if (!vec.label) return;
      const [a, b] = [project(vec.from), project(vec.to)];
      if (inside(a) || inside(b)) next.push(arrowTag(`v-${i}`, tr(vec.label), vec.kind, a, b));
    });
    const viewProj = new THREE.Matrix4().multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse);
    const placed = layoutTags(next, rect.width, rect.height, { occupied: occupancy(s, viewProj.elements, rect.width, rect.height), previous: placesRef.current });
    for (const t of placed) {
      // a label that had to leave its place appears softly at the new one instead of jumping there
      const old = placesRef.current.get(t.key);
      if (old && Math.hypot(t.px - old.px, t.py - old.py) > 24 && Math.hypot(t.px - t.x - old.px + old.x, t.py - t.y - old.py + old.y) > 24) hopsRef.current.set(t.key, (hopsRef.current.get(t.key) ?? 0) + 1);
    }
    placesRef.current = new Map(placed.map((t) => [t.key, t]));
    setTags(placed);
  }, []);

  const renderOnce = useCallback(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    ctx.renderer.render(ctx.scene3d, ctx.camera);
    projectLabels();
  }, [projectLabels]);

  const applyPreset = useCallback(
    (preset: CamPreset) => {
      const ctx = threeRef.current;
      if (!ctx) return;
      presetRef.current = preset;
      movedRef.current = false;
      const points = extentRef.current ?? extentPoints([sceneDataRef.current]);
      const cam = fitCamera(points, (preset === 'iso' && sceneDataRef.current.viewDir) || PRESET_DIR[preset], (ctx.camera.fov * Math.PI) / 180, ctx.camera.aspect);
      ctx.controls.target.set(cam.target.x, cam.target.y, cam.target.z);
      ctx.camera.position.set(cam.position.x, cam.position.y, cam.position.z);
      ctx.camera.near = Math.max(0.05, cam.distance * 0.01);
      ctx.camera.far = cam.distance * 30;
      ctx.camera.updateProjectionMatrix();
      ctx.studio.frame(points);
      ctx.controls.update();
      renderOnce();
    },
    [renderOnce],
  );

  // Watch theme changes (`meta[name="color-scheme"]` + OS media query)
  useEffect(() => {
    const sync = () => setDark(isDarkRendered());
    const meta = document.querySelector('meta[name="color-scheme"]');
    const obs = new MutationObserver(sync);
    if (meta) obs.observe(meta, { attributes: true, attributeFilter: ['content'] });
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener('change', sync);
    return () => {
      obs.disconnect();
      mq?.removeEventListener('change', sync);
    };
  }, []);

  // Initialize WebGL renderer, lighting and OrbitControls once
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const mats = matsRef.current;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (e) {
      setWebglError((e as Error).message || 'WebGL');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.localClippingEnabled = true;

    const scene3d = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 760 / 380, 0.5, 10000);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = false;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.8;

    const studio = new ViewStudio(renderer, scene3d);

    const content = new THREE.Group();
    const arrows = new THREE.Group();
    scene3d.add(content, arrows);

    threeRef.current = { renderer, scene3d, camera, controls, content, arrows, studio };

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      const w = Math.max(200, r.width);
      const h = Math.max(200, r.height);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (movedRef.current) renderOnce();
      else applyPreset(presetRef.current);
    };
    const onStart = () => {
      movedRef.current = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    controls.addEventListener('change', renderOnce);
    controls.addEventListener('start', onStart);

    resize();

    return () => {
      ro.disconnect();
      controls.removeEventListener('change', renderOnce);
      controls.removeEventListener('start', onStart);
      controls.dispose();
      disposeGroup(content, false);
      disposeGroup(arrows);
      partsRef.current.clear();
      mats.forEach((m) => m.dispose());
      mats.clear();
      studio.dispose();
      renderer.dispose();
      threeRef.current = null;
    };
  }, [applyPreset, renderOnce]);

  // A new process variant starts from the first view; new dimensions refit the camera unless the user has moved it
  useEffect(() => {
    placesRef.current = new Map();
    applyPreset(firstPreset);
  }, [sceneKey, firstPreset, applyPreset]);
  useEffect(() => {
    placesRef.current = new Map();
    projectLabels();
  }, [labels, lang, projectLabels]);
  useEffect(() => {
    if (!movedRef.current) applyPreset(presetRef.current);
  }, [extent, applyPreset]);

  // Rebuild meshes & vectors on progress / input / theme / cutaway / strain change
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;

    const clipPlanes = makeClipPlanes(scene.clipBox);
    const edgeColor = dark ? '#cbd5e1' : '#273345';
    // everything that decides how a part looks, apart from its mesh
    const look = `${dark}|${material.id}|${JSON.stringify(scene.clipBox ?? null)}`;
    const seen = new Set<string>();
    const shared = <T extends THREE.Material>(key: string, make: () => T): T => {
      let m = matsRef.current.get(key) as T | undefined;
      if (!m) matsRef.current.set(key, (m = make()));
      return m;
    };
    if (lookRef.current !== look) {
      // other theme, material or cut: all parts are made again
      for (const old of partsRef.current.values()) {
        disposeGroup(old.group, false);
        ctx.content.remove(old.group);
      }
      partsRef.current.clear();
      matsRef.current.forEach((m) => m.dispose());
      matsRef.current.clear();
      ctx.studio.theme(dark);
      lookRef.current = look;
    }
    ctx.studio.heat(scene);

    for (const part of scene.parts) {
      if (part.mesh.indices.length === 0 || part.instances?.length === 0) continue;
      seen.add(part.id);
      const key = `${part.role}|${part.opacity}|${part.edges}|${Boolean(part.mesh.colors)}|${part.instances ? 'many' : ''}|${part.tint ? `${part.tint[0]}${Math.round(part.tint[1] * 24)}` : ''}`;
      const old = partsRef.current.get(part.id);
      if (part.instances) {
        const have = old?.group.children[0] as THREE.InstancedMesh | undefined;
        if (old && have && old.key === key && have.instanceMatrix.count >= part.instances.length && sameMesh(old.mesh, part.mesh)) {
          placeInstances(have, part.instances); // the same bodies at new places
          continue;
        }
      } else if (old && old.key === key && sameMesh(old.mesh, part.mesh)) continue; // stands still: keep it on the GPU
      if (old) {
        disposeGroup(old.group, false);
        ctx.content.remove(old.group);
      }
      const group = new THREE.Group();
      const mat = shared(`part|${key}`, () => roleMaterial(part.role, material, Boolean(part.mesh.colors), dark, part.opacity, clipPlanes, ctx.studio.inv, part.tint && [part.tint[0], Math.round(part.tint[1] * 24) / 24]));
      if (part.instances) {
        const many = new THREE.InstancedMesh(buildBufferGeometry(part), mat, Math.ceil(part.instances.length * 1.5) + 8);
        many.frustumCulled = false; // the copies move, their common box is not kept up to date
        many.castShadow = !SEE_THROUGH.includes(part.role) && part.role !== 'spark' && part.instances.length < 400;
        placeInstances(many, part.instances);
        group.add(many);
        ctx.content.add(group);
        partsRef.current.set(part.id, { key, mesh: part.mesh, group });
        continue;
      }
      const mesh = new THREE.Mesh(buildBufferGeometry(part), mat);
      mesh.castShadow = !SEE_THROUGH.includes(part.role) && part.role !== 'spark' && (part.opacity ?? 1) > 0.6;
      mesh.receiveShadow = true;
      group.add(mesh);
      if (part.edges !== false && (part.role === 'ghost' || !SEE_THROUGH.includes(part.role)) && part.role !== 'spark') {
        const lines = new THREE.BufferGeometry();
        lines.setAttribute('position', new THREE.BufferAttribute(creaseEdges(part.mesh), 3));
        const lineMat = shared(`line|${part.role === 'ghost'}`, () => new THREE.LineBasicMaterial({
          color: edgeColor,
          transparent: true,
          opacity: part.role === 'ghost' ? 0.35 : dark ? 0.26 : 0.4,
          ...(clipPlanes && { clippingPlanes: clipPlanes }),
        }));
        group.add(new THREE.LineSegments(lines, lineMat));
      }
      ctx.content.add(group);
      partsRef.current.set(part.id, { key, mesh: part.mesh, group });
    }
    for (const [id, old] of partsRef.current) {
      if (seen.has(id)) continue;
      disposeGroup(old.group, false);
      ctx.content.remove(old.group);
      partsRef.current.delete(id);
    }

    // the colours of the arrows stay: a material made new for every picture is compiled again every time (about 6 ms)
    disposeGroup(ctx.arrows, false);
    // 3D velocity (blue) & force (red) vector arrows
    for (const vec of scene.vectors ?? []) {
      const from = new THREE.Vector3(vec.from.x, vec.from.y, vec.from.z);
      const to = new THREE.Vector3(vec.to.x, vec.to.y, vec.to.z);
      const delta = to.clone().sub(from);
      const len = delta.length();
      if (len <= 1e-3) continue;
      const color = vec.kind === 'force' ? (dark ? '#f0727a' : '#b4232a') : dark ? '#6db1f0' : '#1f5fa8';
      const dir = delta.normalize();
      const headLen = len * 0.32;
      const shaftLen = len - headLen;
      const rShaft = headLen * 0.2;

      const arrowGroup = new THREE.Group();
      const arrowMat = shared(`arrow|${vec.kind}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.1 }));
      const shaftGeom = new THREE.CylinderGeometry(rShaft, rShaft, shaftLen, 14);
      shaftGeom.translate(0, shaftLen * 0.5, 0);
      const headGeom = new THREE.ConeGeometry(rShaft * 2.4, headLen, 16);
      headGeom.translate(0, shaftLen + headLen * 0.5, 0);

      arrowGroup.add(new THREE.Mesh(shaftGeom, arrowMat), new THREE.Mesh(headGeom, arrowMat));
      arrowGroup.position.copy(from);
      arrowGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      ctx.arrows.add(arrowGroup);
    }

    renderOnce();
  }, [scene, material, dark, renderOnce]);

  const ariaLabel = useMemo(() => (named ? `${tr(scene.view)} (${tr(material.name)})` : tr(scene.view)), [scene.view, material.name, named, lang]);

  if (webglError) {
    return <div className="view-empty">{tr('The 3D view cannot be shown on this computer:')} {webglError}</div>;
  }

  return (
    <div className="proc-view">
      <figure className="sheet solid-sheet">
        <figcaption>
          <span>{tr(scene.view)}</span>
          <span className="solid-tools">
            {!scene.uncut && (
              <button
                type="button"
                className={cutaway ? 'pill-mini active' : 'pill-mini'}
                aria-pressed={cutaway}
                onClick={onToggleCutaway}
              >
                {tr('Cutaway')}
              </button>
            )}
            <button type="button" className="pill-mini" onClick={() => applyPreset('iso')}>
              {tr('Iso')}
            </button>
            <button type="button" className="pill-mini" onClick={() => applyPreset('front')}>
              {tr('Front')}
            </button>
            <button type="button" className="pill-mini" onClick={() => applyPreset('right')}>
              {tr('Side')}
            </button>
            <span className="solid-scale">{tr(scene.scale ?? 'Drag to orbit · Scroll to zoom')}</span>
          </span>
        </figcaption>
        <div ref={wrapRef} className="solid-canvas-wrap">
          <canvas ref={canvasRef} role="img" aria-label={ariaLabel} />
          {tags.length > 0 && (
            <div className="solid-tags" aria-hidden="true">
              <svg className="solid-leads">
                {tags.filter((t) => t.led).map((t) => (
                  <g key={`${t.key}:${hopsRef.current.get(t.key) ?? 0}`}>
                    <line x1={t.x} y1={t.y} x2={t.lx} y2={t.ly} />
                    <circle cx={t.x} cy={t.y} r={2.2} />
                  </g>
                ))}
              </svg>
              {tags.map((t) => (
                <span
                  key={`${t.key}:${hopsRef.current.get(t.key) ?? 0}`}
                  className={`solid-tag tone-${t.tone}`}
                  style={{ left: `${t.px.toFixed(1)}px`, top: `${t.py.toFixed(1)}px`, minWidth: `${t.w.toFixed(0)}px` }}
                >
                  {t.text}
                </span>
              ))}
            </div>
          )}
        </div>
      </figure>
      {scene.stages && <StageStrip stages={scene.stages} progress={progress} />}
      <Hud items={named ? [['Material', material.name], ...scene.hud] : scene.hud} />
      {scene.strainMax !== undefined && (
        <ContourBar
          show={strain}
          onToggle={onToggleStrain}
          current={scene.strainNote}
          max={scene.strainMax}
        />
      )}
    </div>
  );
}
