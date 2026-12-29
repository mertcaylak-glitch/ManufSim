// Page behind scripts/dev/render-solids.mjs: a grid of 3D views (and, with `flat`, the 2D drawing of the same state).
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import '../../../src/styles.css';
import SolidView, { type CamPreset } from '../../../src/components/three/SolidView';
import { TechDefs } from '../../../src/components/svg/TechDefs';
import { extentPoints } from '../../../src/core/solidView';
import type { Values } from '../../../src/core/types';
import { startMaterial, startValues, str, usesMaterial } from '../../../src/core/values';
import { setLang } from '../../../src/i18n';
import { getMaterial } from '../../../src/materials/materials';
import { PROCESS_MODULES } from '../../../src/processes/registry';

interface Cell { mod: string; values: Values; progress: number; cutaway: boolean; strain: boolean; preset: CamPreset; flat?: boolean; mat?: string }
interface Spec { cells: Cell[]; cols: number; width: number; theme: string; labels?: boolean; lang?: 'tr' }

const spec = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(1))))) as Spec;
document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')!.content = spec.theme;
const no = () => {};

function One({ c, i }: { c: Cell; i: number }) {
  const mod = PROCESS_MODULES.find((m) => m.id === c.mod)!;
  const op = str({ [mod.inputs[0].key]: mod.inputs[0].default, ...c.values }, mod.inputs[0].key);
  const v = { ...startValues(mod, op), ...c.values };
  const m = getMaterial(c.mat ?? startMaterial(mod, op));
  const r = mod.compute(v, m);
  const name = `${c.mod} ${JSON.stringify(c.values)} @${c.progress}${r.ok ? '' : ' NOT OK'}`;
  const solid = mod.solid;
  return (
    <div style={{ padding: 6, width: spec.width - 12 }}>
      <h6 style={{ margin: '0 0 2px', fontSize: 12 }}>{name}</h6>
      <div className={spec.labels === false ? 'view labels-off' : 'view'}>
        {c.flat ? (
          <mod.View values={v} material={m} progress={c.progress} result={r} />
        ) : solid && (mod.hasSolid?.(v) ?? true) && r.ok ? (
          <SolidView
            sceneKey={String(i)}
            scene={solid(v, m, c.progress, { cutaway: c.cutaway, strain: c.strain })}
            extent={extentPoints([0, 0.5, 1].map((p) => solid(v, m, p, { strain: false, cutaway: false })))}
            preset={c.preset}
            material={m}
            named={usesMaterial(mod, v)}
            progress={c.progress}
            cutaway={c.cutaway}
            onToggleCutaway={no}
            strain={c.strain}
            onToggleStrain={no}
            labels={spec.labels !== false}
          />
        ) : (
          <p>no 3D scene</p>
        )}
      </div>
    </div>
  );
}

if (spec.lang) await setLang(spec.lang);
createRoot(document.getElementById('root')!).render(
  <>
    <TechDefs />
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${spec.cols}, ${spec.width}px)`, width: spec.cols * spec.width }}>
      {spec.cells.map((c, i) => <One key={i} c={c} i={i} />)}
    </div>
  </>,
);
