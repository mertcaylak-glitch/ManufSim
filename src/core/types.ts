import type { FC } from 'react';
import type { Pt } from './geometry2d';
import type { SolidOptions, SolidScene } from './solid3d';
import type { Material, MaterialGroup, MaterialPropKey } from '../materials/materials';

/** Raw user inputs, keyed by field key. Numbers are always stored in the field's own unit. */
export type Values = Record<string, number | string>;

interface FieldBase {
  key: string;
  label: string;
  /** Inputs with the same group are rendered together, in order of first appearance. */
  group?: string;
  help?: string;
  /** Hide the field (and ignore its value in the UI) unless this returns true. */
  showIf?: (v: Values) => boolean;
}

export interface NumberField extends FieldBase {
  kind: 'number';
  /** TeX symbol, e.g. "D_0". */
  symbol?: string;
  unit?: string;
  min?: number;
  max?: number;
  /** Defaults to "any". Use 1 for integer fields. */
  step?: number;
  default: number;
}

export interface SelectField extends FieldBase {
  kind: 'select';
  options: { value: string; label: string }[];
  default: string;
}

export type InputField = NumberField | SelectField;

export interface OutputValue {
  key: string;
  label: string;
  /** TeX symbol. */
  symbol?: string;
  value: number;
  unit?: string;
  /** Significant digits (default 4). */
  digits?: number;
  /** Shown larger in the results panel. */
  primary?: boolean;
}

/** One line of the worked derivation: formula -> substitution -> result, written in TeX. */
export interface Step {
  title: string;
  tex: string;
  note?: string;
}

export interface Warning {
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface ComputeResult {
  /** false when inputs are physically invalid; the view and charts are then hidden. */
  ok: boolean;
  outputs: OutputValue[];
  steps: Step[];
  warnings: Warning[];
  /** Free-form numeric data shared with the view / charts (e.g. R, F). */
  data?: Record<string, number>;
}

export interface ChartSeries {
  label: string;
  points: [number, number][];
  dashed?: boolean;
}

export interface ChartSpec {
  id: string;
  title: string;
  xLabel: string;
  yLabel: string;
  series: ChartSeries[];
  /** Dynamic charts: x position of the playback cursor for a given progress (0..1). */
  cursor?: (progress: number) => number;
  /** Static charts: highlight the current operating point. */
  marker?: [number, number];
  /** Additional highlighted points (e.g. measured data used for a curve fit). */
  markers?: [number, number][];
}

export interface ViewProps {
  values: Values;
  material: Material;
  /** Normalised process progress, 0 = start, 1 = end of stroke. */
  progress: number;
  result: ComputeResult;
}

export type Category =
  | 'bulk'
  | 'sheet'
  | 'casting'
  | 'machining'
  | 'abrasive'
  | 'nontraditional'
  | 'polymer'
  | 'additive'
  | 'materials';

export const CATEGORY_LABELS: Record<Category, string> = {
  bulk: 'Bulk Deformation',
  sheet: 'Sheet Metal Forming',
  casting: 'Casting & Solidification',
  machining: 'Machining',
  abrasive: 'Abrasive Finishing',
  nontraditional: 'Non-Traditional Machining',
  polymer: 'Polymer Processing',
  additive: 'Additive Manufacturing',
  materials: 'Material Mechanics',
};

/**
 * Contract every manufacturing process implements.
 * Physics lives in pure functions (compute/charts/readouts); `View` only draws a frame.
 * A future 3D renderer can be added as another view that consumes the same data.
 */
/**
 * Geometry of one animation frame, exposed for the physics invariant tests
 * (src/processes/kinematics.test.ts). All lengths are drawn px.
 */
export interface FrameProbe {
  /** Current phase name of a multi-stage cycle. */
  phase?: string;
  /** Drawn workpiece outlines. `revolve` = half-section revolved about axisX (or axisY). */
  material?: { pts: Pt[]; kind: 'plane' | 'revolve'; axisX?: number; axisY?: number }[];
  /** Material must be conserved in this frame (false during e.g. pouring or cutting). */
  conserving?: boolean;
  /** Leading edge of the product along its exit direction; must never move backwards. */
  front?: number;
  /** Signed tool–workpiece gaps (px) of tools that are in contact now. */
  gaps?: Record<string, number>;
  /** Tool dimensions that must stay constant (rigid tools). */
  rigid?: Record<string, number>;
  /** At p = 1: drawn dimension (converted back to mm) vs the computed one. */
  final?: { name: string; drawnMm: number; expectedMm: number }[];
  /** True when a visual floor/ceiling distorts the drawing (then shown as "not to scale"). */
  schematic?: boolean;
}

/** How exercises are made for an operation (src/core/practice.ts). Everything is optional. */
export interface PracticeRule {
  /** Results that can be asked. Default: the main results. */
  ask?: string[];
  /** Values that differ from the defaults in every exercise (a cylinder in centrifugal casting). */
  base?: Values;
  /** Inputs that keep their value: standard test loads, constants of a formula. */
  keep?: string[];
  /** Inputs that vary, but not in the second question: the readings of one test belong together. */
  still?: string[];
  /** Readings of one test: they keep their proportions exactly. */
  together?: string[];
  /** Choices that never come up, as "key:value". */
  skip?: string[];
  /** Inputs not named among the givens, because the others show them: "key" or "key:value". */
  silent?: string[];
  /** What the formulas take for granted and no input shows. `for`: only for these results. */
  facts?: { label: string; symbol?: string; value: number | string; unit?: string; for?: string[] }[];
}

export interface ProcessModule {
  id: string;
  name: string;
  category: Category;
  /** Engineering discipline / process classification badge. */
  chapter: string;
  summary: string;
  inputs: InputField[];
  /** Material properties the module needs (rendered as editable fields). */
  materialProps: MaterialPropKey[] | ((v: Values) => MaterialPropKey[]);
  /** Is there a material to choose? Default: when there is a property to enter. Constants of the plastics have no input. */
  usesMaterial?(v: Values): boolean;
  /** Groups of the material library that can be chosen, for all operations or for each. Default: the metals. Operations with different groups need a start material of their own. */
  allowedMaterialGroups?: MaterialGroup[] | ((op: string) => MaterialGroup[]);
  defaultMaterial?: string;
  /** What an operation (the key) opens with where the defaults of the inputs or the default material do not suit it. */
  starts?: Record<string, { values?: Values; material?: string }>;
  compute(v: Values, m: Material): ComputeResult;
  /** Real process duration in seconds, used for the time readout. */
  duration?(v: Values, m: Material): number;
  /** Real time at a given progress for multi-phase animations (defaults to progress × duration). */
  timeAt?(v: Values, m: Material, progress: number): number;
  /** Frame geometry for the physics invariant tests. */
  frame?(v: Values, m: Material, progress: number): FrameProbe;
  /** Draws one moment without showing it: slow calculations (flow, freezing) are then ready before the animation runs. */
  warm?(v: Values, m: Material, progress: number): void;
  /** Pure declarative 3D solid scene for the optional WebGL 3D view. */
  solid?(v: Values, m: Material, progress: number, opts: SolidOptions): SolidScene;
  /** False for variants that are only drawn in 2D (diagrams, plane layouts). Default: every variant has a 3D scene. */
  hasSolid?(v: Values): boolean;
  /** Id of a film (src/film) that shows the whole process for this variant, or undefined. */
  film?(v: Values): string | undefined;
  charts?(v: Values, m: Material, r: ComputeResult): ChartSpec[];
  /** Exercises of an operation; false when there is no formula for it. */
  practice?(op: string): PracticeRule | false;
  View: FC<ViewProps>;
}
