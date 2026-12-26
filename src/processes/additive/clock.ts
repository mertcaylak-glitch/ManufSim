/** The clock of the additive drawings: two consecutive layers at mid-height of the part. */
import { clamp } from '../../core/numeric';

export interface StageDef<K extends string = string> {
  name: string;
  kind: K;
  layer: 0 | 1;
  /** Share of the picture time (any unit) and real duration, s. */
  share: number;
  s: number;
}

export interface Clock<K extends string = string> {
  stages: [string, number][];
  kind: K;
  layer: 0 | 1;
  /** Index of the stage, share of it that has passed. */
  i: number;
  u: number;
  /** Real time since the start of the two layers and their total, s. */
  tNow: number;
  T: number;
}

/** Stage, share of it and real time at `progress`. The strip shows readable shares, the clock the real seconds. */
export function clock<K extends string>(defs: StageDef<K>[], progress: number): Clock<K> {
  const sum = defs.reduce((a, d) => a + d.share, 0);
  const T = defs.reduce((a, d) => a + d.s, 0);
  let end = 0;
  const stages = defs.map((d): [string, number] => [d.name, (end += d.share / sum)]);
  stages[stages.length - 1][1] = 1;
  const p = clamp(progress, 0, 1);
  let i = stages.findIndex(([, e]) => p < e);
  if (i < 0) i = defs.length - 1;
  const a = i > 0 ? stages[i - 1][1] : 0;
  const u = clamp((p - a) / (stages[i][1] - a), 0, 1);
  const before = defs.slice(0, i).reduce((x, d) => x + d.s, 0);
  return { stages, kind: defs[i].kind, layer: defs[i].layer, i, u, tNow: before + u * defs[i].s, T };
}

/** The same stages for layer n and layer n + 1; `main` is the stage that carries the number of the layer. */
export const twice = <K extends string>(defs: Omit<StageDef<K>, 'layer'>[], n: number, main: K): StageDef<K>[] =>
  ([0, 1] as const).flatMap((layer) => defs.map((d) => ({ ...d, layer, name: d.kind === main ? `${d.name} ${n + layer}` : d.name })));

