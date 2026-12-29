/**
 * Physics invariants of the animations.
 *
 * G0  every view changes between progress 0 and 1 (except the KNOWN_STATIC list, which may only shrink)
 * For modules that expose `frame()` (FrameProbe), over a fine progress grid:
 * G1  all probe numbers are finite
 * G2  drawn material volume/area stays constant (±3 %) in conserving frames
 * G3  the product front never moves backwards
 * G4  tools in contact touch the workpiece (|gap| ≤ 0.75 px)
 * G5  rigid tool dimensions stay constant
 * G8  at p = 1 the drawn dimensions match compute() (±2 %) unless the frame is schematic
 * G9  the values an operation opens with are drawn to scale (except NOT_TO_SCALE)
 */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { linspace } from '../core/numeric';
import { polygonArea, revolvedVolume, revolvedVolumeY } from '../core/geometry2d';
import type { FrameProbe, ProcessModule, Values } from '../core/types';
import { PROCESS_MODULES } from './registry';
import { materialOf, selectCombos, starts } from './testUtils';

/** Views that may ignore `progress` (none — every animation must move). Never add entries. */
const KNOWN_STATIC: { module: string; match: Record<string, string[]> }[] = [];

/** In additive manufacturing only the bead of FFF is drawn to scale: a layer of 0.1 mm under a whole machine would not be seen. */
const NOT_TO_SCALE = (mod: ProcessModule, v: Values) => mod.id === 'additive' && v.mode !== 'fff';

const isKnownStatic = (mod: ProcessModule, v: Values) =>
  KNOWN_STATIC.some((k) => k.module === mod.id && Object.entries(k.match).every(([key, vals]) => vals.includes(String(v[key]))));

const label = (mod: ProcessModule, v: Values) =>
  `${mod.id} ${mod.inputs
    .filter((f) => f.kind === 'select')
    .map((f) => `${f.key}=${v[f.key]}`)
    .join(',')}`;

function materialMeasure(f: FrameProbe): number {
  let s = 0;
  for (const m of f.material ?? []) {
    if (m.kind === 'plane') s += polygonArea(m.pts);
    else if (m.axisY !== undefined) s += revolvedVolumeY(m.pts, m.axisY);
    else s += revolvedVolume(m.pts, m.axisX ?? 0);
  }
  return s;
}

function allFinite(f: FrameProbe): boolean {
  const nums: number[] = [];
  if (f.front !== undefined) nums.push(f.front);
  for (const r of [f.gaps, f.rigid]) if (r) nums.push(...Object.values(r));
  for (const m of f.material ?? []) for (const p of m.pts) nums.push(p.x, p.y);
  for (const d of f.final ?? []) nums.push(d.drawnMm, d.expectedMm);
  return nums.every(Number.isFinite);
}

describe('G0: every animation moves', () => {
  for (const mod of PROCESS_MODULES) {
    it(mod.id, () => {
      for (const v of selectCombos(mod, 300)) {
        const m = materialOf(mod, v);
        const r = mod.compute(v, m);
        if (!r.ok) continue;
        const a = renderToStaticMarkup(<mod.View values={v} material={m} progress={0} result={r} />);
        const b = renderToStaticMarkup(<mod.View values={v} material={m} progress={1} result={r} />);
        if (isKnownStatic(mod, v)) expect(a, `${label(mod, v)} now moves — remove it from KNOWN_STATIC`).toBe(b);
        else expect(a, `${label(mod, v)} does not change with progress`).not.toBe(b);
      }
    });
  }
});

const GRID = linspace(0, 1, 81);

describe('Frame invariants (modules exposing frame())', () => {
  if (!PROCESS_MODULES.some((x) => x.frame)) it.todo('no module exposes frame() yet');
  for (const mod of PROCESS_MODULES.filter((x) => x.frame)) {
    it(mod.id, () => {
      const opening = new Set(starts(mod).map((v) => JSON.stringify(v)));
      for (const v of selectCombos(mod, 300)) {
        const m = materialOf(mod, v);
        const r = mod.compute(v, m);
        if (!r.ok) continue;
        const name = label(mod, v);
        const frames = GRID.map((p) => ({ p, f: (mod.frame as NonNullable<ProcessModule['frame']>)(v, m, p) }));
        let front = -Infinity;
        let rigid0: Record<string, number> | undefined;
        const measures: number[] = [];
        for (const { p, f } of frames) {
          const at = `${name} @${p.toFixed(4)}`;
          expect(allFinite(f), `G1 ${at}`).toBe(true);
          if (f.front !== undefined) {
            expect(f.front, `G3 product front moved backwards ${at}`).toBeGreaterThanOrEqual(front - 0.5);
            front = Math.max(front, f.front);
          }
          for (const [k, g] of Object.entries(f.gaps ?? {})) expect(Math.abs(g), `G4 gap "${k}" ${at}`).toBeLessThanOrEqual(0.75);
          if (f.rigid) {
            rigid0 ??= f.rigid;
            for (const [k, d] of Object.entries(f.rigid)) expect(d, `G5 rigid "${k}" ${at}`).toBeCloseTo(rigid0[k] ?? d, 0);
          }
          if (f.conserving !== false && f.material?.length) measures.push(materialMeasure(f));
        }
        if (measures.length > 1) {
          const ratio = Math.max(...measures) / Math.min(...measures);
          expect(ratio, `G2 drawn material not conserved (max/min) ${name}`).toBeLessThanOrEqual(1.03);
        }
        const last = frames[frames.length - 1].f;
        if (!last.schematic) {
          for (const d of last.final ?? []) {
            expect(Math.abs(d.drawnMm / d.expectedMm - 1), `G8 final ${d.name}: drawn ${d.drawnMm} vs ${d.expectedMm} mm — ${name}`).toBeLessThanOrEqual(0.02);
          }
        }
        if (opening.has(JSON.stringify(v))) {
          expect(frames.some(({ f }) => f.schematic), `G9 start values not drawn to scale — ${name}`).toBe(NOT_TO_SCALE(mod, v));
        }
      }
    });
  }
});
