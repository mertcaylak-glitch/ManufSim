import type { ReactNode } from 'react';
import { rect, type Scene, type Shape } from '../../core/shapes';
import type { MetalPalette } from '../../materials/materials';
import { getLang, tr } from '../../i18n';
import { ShapeView } from './ShapeView';

/** Process stages as a segmented bar; the running stage is highlighted and fills with progress. */
export function StageStrip({ stages, progress }: { stages: [string, number][]; progress: number }) {
  let start = 0;
  return (
    <ol className="stages" aria-label={tr('Process stages')}>
      {stages.map(([stage, end], i) => {
        const name = tr(stage);
        const a = start;
        start = end;
        const u = Math.min(1, Math.max(0, (progress - a) / Math.max(1e-6, end - a)));
        const active = progress >= a && (progress < end || i === stages.length - 1);
        return (
          <li key={i} style={{ flexGrow: Math.max(0.06, end - a), minWidth: `min(${Math.min(name.length + (name === stage ? 0 : 1), 16)}ch, ${(100 / stages.length - 1).toFixed(1)}%)` }} className={active ? 'active' : u >= 1 ? 'done' : undefined} aria-current={active ? 'step' : undefined}>
            <span className="stage-bar">
              <span style={{ width: `${u * 100}%` }} />
            </span>
            <span className="stage-name">{name}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Data strip under a drawing. */
export function Hud({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="view-hud">
      {items.map(([k, v]) => (
        <span key={k}>
          <strong>{tr(k)}</strong>
          <span>{typeof v === 'string' ? tr(v) : v}</span>
        </span>
      ))}
    </div>
  );
}

/** Drawing sheet: clipped SVG under a caption strip that names the view. */
export function Sheet({ W, H, label, view, scale, pal, shapes, children }: { W: number; H: number; label: string; view?: string; scale?: string; pal: MetalPalette; shapes?: Shape[]; children?: ReactNode }) {
  return (
    <figure className="sheet">
      {view && (
        <figcaption>
          <span>{tr(view)}</span>
          <span>{tr(scale ?? 'Schematic, not to scale')}</span>
        </figcaption>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={getLang() === 'en' ? label : tr(view ?? label)}>
        {shapes && <ShapeView shapes={[{ k: 'group', clip: rect(0, 0, W, H), shapes }]} pal={pal} />}
        {children}
      </svg>
    </figure>
  );
}

/** Complete view of a declarative scene: drawing, stages and data strip. */
export function SceneView({ scene, W, H, pal, label, progress, children }: { scene: Scene; W: number; H: number; pal: MetalPalette; label: string; progress: number; children?: ReactNode }) {
  return (
    <div className="proc-view">
      <Sheet W={W} H={H} label={label} view={scene.view} pal={pal} shapes={scene.shapes} />
      {scene.stages && <StageStrip stages={scene.stages} progress={progress} />}
      <Hud items={scene.hud} />
      {children}
    </div>
  );
}
