import { useState } from 'react';
import type { ViewProps } from '../../core/types';
import { fmt } from '../../core/format';
import { getMetalPalette } from '../../core/colormap';
import { ContourBar } from '../../components/svg/ContourBar';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { W, extrusionDrawing, extrusionScale } from './draw';
import { readParams, solve } from './physics';
import { tr } from '../../i18n';

/** Longitudinal sections of the six extrusion variants with live force and pressure. */
export function ExtrusionView({ values, material, progress, result }: ViewProps) {
  const [strain, setStrain] = useState(false);
  if (!result.ok) return <div className="view-empty">{tr('Adjust inputs to a physically valid configuration to preview the simulation.')}</div>;
  const p = readParams(values, material);
  const sol = solve(p);
  const hot = p.temp === 'hot'; // no material to choose then
  const eMax = extrusionScale(sol);
  const d = extrusionDrawing(p, sol, progress, { strain, eMax, hot, work: hot ? 'hot' : 'work' });
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={getMetalPalette(material, false)} shapes={d.shapes} label={`${p.type} extrusion${hot ? '' : ` of ${material.name}`}: billet D0=${p.D0} mm, L0=${p.L0} mm, R=${fmt(sol.R, 3)}`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={hot ? d.hud : [['Material', `${material.name}, cold`], ...d.hud]} />
      <ContourBar show={strain} onToggle={() => setStrain((v) => !v)} current={`Homogeneous strain ε = ln R = ${fmt(sol.eps, 3)}`} max={eMax} />
    </div>
  );
}
