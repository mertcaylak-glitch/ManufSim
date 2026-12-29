import { useState } from 'react';
import type { ChartSpec, ComputeResult, InputField, OutputValue, ProcessModule, Step, Values, ViewProps, Warning } from '../../core/types';
import { getMetalPalette } from '../../core/colormap';
import { fmt, scaleForce, texNum, texQ, texScaled } from '../../core/format';
import { DEG, linspace } from '../../core/numeric';
import { num, str, usesMaterial } from '../../core/values';
import type { Material, MaterialPropKey } from '../../materials/materials';
import { ContourBar } from '../../components/svg/ContourBar';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { W, sheetDrawing } from './draw';
import { hasSheetSolid, sheetSolid } from './solid';
import { bendAngle, drawability, guillotineArea, ironing, readSheet, springback, type SheetMode } from './model';
import { nestLayout } from './scene';
import { tr } from '../../i18n';

/**
 * Sheet-metal forming (Kalpakjian Ch. 7).
 *   shearing     F_max = 0.7 UTS A_shear;  circle A = π d t, straight blade A = L t,
 *                inclined blade (angle λ) A = t·l = t²/tan λ with l = t/tan λ;  clearance c = a t (Groover)
 *   blank layout scrap = 1 − n(πD²/4)/(p W), p = D + s, staggered rows h = p sin 60°
 *   bending      L_b = α(R + kT) (ideal k = 0.5),  e = 1/((2R/T) + 1),  R_min = T(50/r − 1),
 *                F_max = k UTS L T²/W (V-die 1.2–1.33, U-die 0.67, wiping die 0.33),
 *                R_i/R_f = 4(R_iY/ET)³ − 3(R_iY/ET) + 1,  K_s = α_f/α_i = (2R_i/T + 1)/(2R_f/T + 1)
 *   beading      R_i = D/2 − T, springback as above, OD = 2R_f + 2T
 *   deep drawing F_max = π D_p T UTS (D₀/D_p − 0.7),  R̄ = (R₀ + 2R₄₅ + R₉₀)/4,  ΔR = (R₀ − 2R₄₅ + R₉₀)/2,
 *                LDR = D₀/D_p = 2.3 R̄^0.14,  no blankholder if D₀ − D_p < 5T
 *   ironing      wall-volume constancy, ideal force F = Ȳ ε A_f (ideal drawing model)
 *   stretching   F = L t Y_f,  Y_f = K εⁿ
 *   spinning     shear spinning t_f = t₀ sin α,  F_t = u t₀ f sin α
 */

const modeIs = (v: Values, ...m: SheetMode[]) => (m as string[]).includes(str(v, 'mode'));
const bendModes: SheetMode[] = ['bending', 'u_bending', 'wipe_bending', 'roll_bending'];
const byHeight = (v: Values) => modeIs(v, 'deep_drawing') && str(v, 'blankFrom') === 'height';

const inputs: InputField[] = [
  {
    key: 'mode',
    label: 'Sheet-metal operation',
    group: 'Operation',
    kind: 'select',
    default: 'deep_drawing',
    options: [
      { value: 'deep_drawing', label: 'Deep drawing of a cylindrical cup (force, LDR, anisotropy, earing)' },
      { value: 'ironing', label: 'Ironing of a drawn cup (wall thinning)' },
      { value: 'shearing', label: 'Shearing — blanking & punching (clearance, force)' },
      { value: 'guillotine', label: 'Straight-blade (guillotine) shearing with a blade angle' },
      { value: 'nesting', label: 'Blank layout on a strip — scrap % (single / multiple rows)' },
      { value: 'bending', label: 'V-die bending (bend allowance, force, min. radius, springback)' },
      { value: 'u_bending', label: 'U-die (channel) bending' },
      { value: 'wipe_bending', label: 'Edge (wiping-die) bending' },
      { value: 'roll_bending', label: 'Three-roll (pyramid) plate bending' },
      { value: 'beading', label: 'Bead forming in a die cavity (springback, outside diameter)' },
      { value: 'stretch_forming', label: 'Stretch forming over a form block' },
      { value: 'hydroforming', label: 'Sheet hydroforming / rubber-pad forming' },
      { value: 'spinning', label: 'Shear spinning of a cone (sine law)' },
      { value: 'fld', label: 'Sheet formability — Erichsen cupping & Forming-Limit Diagram (FLD)' },
    ],
  },
  { key: 't', label: 'Sheet thickness (ironing: wall before)', symbol: 'T', unit: 'mm', group: 'Sheet', kind: 'number', min: 0.01, max: 100, default: 2 },
  { key: 'Dblank', label: 'Blank (or hole) diameter', symbol: 'D', unit: 'mm', group: 'Shearing', kind: 'number', min: 0.1, max: 5000, default: 50, showIf: (v) => modeIs(v, 'shearing', 'nesting') },
  { key: 'Lshear', label: 'Sheared length (0 = circle πD)', symbol: 'L', unit: 'mm', group: 'Shearing', kind: 'number', min: 0, max: 1e6, default: 0, help: 'For a non-circular blank enter its perimeter.', showIf: (v) => modeIs(v, 'shearing') },
  {
    key: 'aClear',
    label: 'Clearance allowance',
    symbol: 'a',
    group: 'Shearing',
    kind: 'number',
    min: 0.005,
    max: 0.3,
    default: 0.06,
    help: 'c = a·t per side (Groover: 0.045 soft Al, 0.060 brass/soft steel, 0.075 hard steel).',
    showIf: (v) => modeIs(v, 'shearing'),
  },
  { key: 'Lline', label: 'Length of cut', symbol: 'L', unit: 'mm', group: 'Shearing', kind: 'number', min: 0.1, max: 1e6, default: 1500, showIf: (v) => modeIs(v, 'guillotine') },
  {
    key: 'lambda',
    label: 'Blade (shear) angle',
    symbol: '\\alpha',
    unit: '°',
    group: 'Shearing',
    kind: 'number',
    min: 0,
    max: 30,
    default: 10,
    help: '0° = flat blade, the whole length is sheared at once (A = L·t). An inclined blade shears only l = t/tan α at a time (A = t²/tan α).',
    showIf: (v) => modeIs(v, 'guillotine'),
  },
  { key: 'sBridge', label: 'Clearance between blanks (bridge)', symbol: 's', unit: 'mm', group: 'Blank Layout', kind: 'number', min: 0, max: 1000, default: 2.5, help: 'A usual value is s = 0.1R.', showIf: (v) => modeIs(v, 'nesting') },
  { key: 'eMargin', label: 'Edge margin (blank to strip edge)', symbol: 'e', unit: 'mm', group: 'Blank Layout', kind: 'number', min: 0, max: 1000, default: 2.5, showIf: (v) => modeIs(v, 'nesting') },
  { key: 'rows', label: 'Rows of blanks across the strip', symbol: 'n', group: 'Blank Layout', kind: 'number', min: 1, max: 8, step: 1, default: 1, showIf: (v) => modeIs(v, 'nesting') },
  {
    key: 'layout',
    label: 'Row arrangement',
    group: 'Blank Layout',
    kind: 'select',
    default: 'staggered',
    options: [
      { value: 'staggered', label: 'Staggered (60°, multiple-row blanking)' },
      { value: 'inline', label: 'In line (square grid)' },
    ],
    showIf: (v) => modeIs(v, 'nesting') && num(v, 'rows') > 1,
  },
  { key: 'Ri', label: 'Inside bend radius', symbol: 'R', unit: 'mm', group: 'Bending', kind: 'number', min: 0.01, max: 5000, default: 8, showIf: (v) => modeIs(v, ...bendModes) },
  { key: 'alphaBend', label: 'Bend angle', symbol: '\\alpha', unit: '°', group: 'Bending', kind: 'number', min: 1, max: 180, default: 90, showIf: (v) => modeIs(v, 'bending', 'wipe_bending', 'roll_bending') },
  { key: 'wBend', label: 'Bend length (sheet width along the bend)', symbol: 'L', unit: 'mm', group: 'Bending', kind: 'number', min: 0.1, max: 10000, default: 200, showIf: (v) => modeIs(v, ...bendModes) },
  { key: 'Wdie', label: 'Die opening (roll bending: lower-roll span)', symbol: 'W', unit: 'mm', group: 'Bending', kind: 'number', min: 0.1, max: 10000, default: 25, showIf: (v) => modeIs(v, ...bendModes) },
  { key: 'kbf', label: 'V-die bending-force factor', symbol: 'k', group: 'Bending', kind: 'number', min: 0.1, max: 3, default: 1.33, help: 'V-dies 1.2–1.33. U-die 0.67 and wiping die 0.33 are set by their own modes.', showIf: (v) => modeIs(v, 'bending') },
  { key: 'kba', label: 'Bend-allowance factor', symbol: 'k', group: 'Bending', kind: 'number', min: 0, max: 0.5, default: 0.5, help: 'L_b = α(R + kT); ideal k = 0.5 (neutral axis at mid-thickness). Groover uses 0.33 when R < 2T.', showIf: (v) => modeIs(v, ...bendModes) },
  { key: 'RA', label: 'Tensile reduction of area', symbol: 'r', unit: '%', group: 'Bending', kind: 'number', min: 0.5, max: 100, default: 30, help: 'Minimum bend radius R = T(50/r − 1), r in %.', showIf: (v) => modeIs(v, ...bendModes) },
  { key: 'Dcav', label: 'Die cavity diameter (bead outside Ø when loaded)', symbol: 'D', unit: 'mm', group: 'Bending', kind: 'number', min: 0.5, max: 5000, default: 20, showIf: (v) => modeIs(v, 'beading') },
  {
    key: 'blankFrom',
    label: 'Cup given by',
    group: 'Drawing / Forming',
    kind: 'select',
    default: 'blank',
    options: [
      { value: 'blank', label: 'Blank diameter D₀' },
      { value: 'height', label: 'Cup height h: D₀ = √(D_p² + 4D_p·h)' },
    ],
    showIf: (v) => modeIs(v, 'deep_drawing'),
  },
  { key: 'hCup', label: 'Cup height', symbol: 'h', unit: 'mm', group: 'Drawing / Forming', kind: 'number', min: 0.1, max: 10000, default: 50, help: 'Blank area = bottom + wall of the cup (constant thickness, no trimming allowance).', showIf: byHeight },
  { key: 'Db', label: 'Blank diameter', symbol: 'D_0', unit: 'mm', group: 'Drawing / Forming', kind: 'number', min: 0.1, max: 10000, default: 150, showIf: (v) => modeIs(v, 'deep_drawing', 'hydroforming', 'spinning') && !byHeight(v) },
  { key: 'Dp', label: 'Punch / cavity / mandrel diameter', symbol: 'D_p', unit: 'mm', group: 'Drawing / Forming', kind: 'number', min: 0.1, max: 9999, default: 80, showIf: (v) => modeIs(v, 'deep_drawing', 'hydroforming', 'spinning', 'ironing') },
  { key: 'Rd', label: 'Die corner radius', symbol: 'R_d', unit: 'mm', group: 'Drawing / Forming', kind: 'number', min: 0, max: 500, default: 6, showIf: (v) => modeIs(v, 'deep_drawing') },
  { key: 'R0', label: 'Strain ratio at 0° to rolling', symbol: 'R_0', group: 'Anisotropy (deep drawability)', kind: 'number', min: 0.05, max: 10, default: 0.7, help: 'Normal anisotropy R = ε_w/ε_t from a tensile strip cut at this angle.', showIf: (v) => modeIs(v, 'deep_drawing') },
  { key: 'R45', label: 'Strain ratio at 45°', symbol: 'R_{45}', group: 'Anisotropy (deep drawability)', kind: 'number', min: 0.05, max: 10, default: 0.6, showIf: (v) => modeIs(v, 'deep_drawing') },
  { key: 'R90', label: 'Strain ratio at 90°', symbol: 'R_{90}', group: 'Anisotropy (deep drawability)', kind: 'number', min: 0.05, max: 10, default: 0.8, showIf: (v) => modeIs(v, 'deep_drawing') },
  {
    key: 'ldrSource',
    label: 'Limiting drawing ratio',
    group: 'Anisotropy (deep drawability)',
    kind: 'select',
    default: 'formula',
    options: [
      { value: 'formula', label: 'LDR = 2.3 R̄^0.14 (fit of the LDR–R̄ chart)' },
      { value: 'given', label: 'Read from the chart / given' },
    ],
    showIf: (v) => modeIs(v, 'deep_drawing'),
  },
  { key: 'LDRval', label: 'LDR (read from the chart)', symbol: '\\text{LDR}', group: 'Anisotropy (deep drawability)', kind: 'number', min: 1, max: 4, default: 2.4, help: 'For example LDR ≈ 2.4 for steel with R̄ = 1.125.', showIf: (v) => modeIs(v, 'deep_drawing') && str(v, 'ldrSource') === 'given' },
  { key: 'tIron', label: 'Wall thickness after ironing (ring gap)', symbol: 'T_f', unit: 'mm', group: 'Drawing / Forming', kind: 'number', min: 0.01, max: 100, default: 1.4, showIf: (v) => modeIs(v, 'ironing') },
  { key: 'Hcup0', label: 'Cup height before ironing', symbol: 'H_0', unit: 'mm', group: 'Drawing / Forming', kind: 'number', min: 0.1, max: 10000, default: 60, showIf: (v) => modeIs(v, 'ironing') },
  { key: 'wS', label: 'Sheet width ⟂ stretching', symbol: 'L', unit: 'mm', group: 'Drawing / Forming', kind: 'number', min: 0.1, max: 10000, default: 500, showIf: (v) => modeIs(v, 'stretch_forming') },
  { key: 'l0s', label: 'Initial length in the stretch direction', symbol: 'l_0', unit: 'mm', group: 'Drawing / Forming', kind: 'number', min: 0.1, max: 10000, default: 1000, showIf: (v) => modeIs(v, 'stretch_forming') },
  { key: 'l1s', label: 'Stretched length', symbol: 'l', unit: 'mm', group: 'Drawing / Forming', kind: 'number', min: 0.1, max: 20000, default: 1080, showIf: (v) => modeIs(v, 'stretch_forming') },
  { key: 'pForm', label: 'Forming (fluid) pressure', symbol: 'p', unit: 'MPa', group: 'Drawing / Forming', kind: 'number', min: 0.01, max: 1000, default: 40, showIf: (v) => modeIs(v, 'hydroforming') },
  { key: 'alphaCone', label: 'Cone half-angle', symbol: '\\alpha', unit: '°', group: 'Drawing / Forming', kind: 'number', min: 5, max: 89, default: 30, showIf: (v) => modeIs(v, 'spinning') },
  { key: 'fSpin', label: 'Roller feed', symbol: 'f', unit: 'mm/rev', group: 'Drawing / Forming', kind: 'number', min: 0.01, max: 10, default: 0.5, showIf: (v) => modeIs(v, 'spinning') },
  // FLD / Formability
  { key: 'e1Maj', label: 'Major surface engineering strain', symbol: 'e_1', unit: '%', group: 'Formability (Circle-Grid / FLD)', kind: 'number', min: 1, max: 120, default: 32, showIf: (v) => modeIs(v, 'fld') },
  { key: 'e2Min', label: 'Minor surface engineering strain', symbol: 'e_2', unit: '%', group: 'Formability (Circle-Grid / FLD)', kind: 'number', min: -50, max: 80, default: -10, showIf: (v) => modeIs(v, 'fld') },
  { key: 'fld0', label: 'Plane-strain forming limit FLD₀ (e₂ = 0)', symbol: '\\text{FLD}_0', unit: '%', group: 'Formability (Circle-Grid / FLD)', kind: 'number', min: 10, max: 80, default: 38, help: 'Low-carbon steel sheet typically has FLD₀ ≈ 30–45 %.', showIf: (v) => modeIs(v, 'fld') },
  { key: 'erichsenI', label: 'Erichsen cup depth (20 mm ball punch)', symbol: 'I_E', unit: 'mm', group: 'Formability (Circle-Grid / FLD)', kind: 'number', min: 1, max: 25, default: 10.5, showIf: (v) => modeIs(v, 'fld') },
];

function materialProps(v: Values): MaterialPropKey[] {
  const md = str(v, 'mode') as SheetMode;
  if (md === 'shearing' || md === 'guillotine' || md === 'nesting') return ['UTS'];
  if (bendModes.includes(md)) return ['UTS', 'Y', 'E'];
  if (md === 'beading') return ['Y', 'E'];
  if (md === 'deep_drawing') return ['UTS', 'Y'];
  if (md === 'stretch_forming' || md === 'spinning' || md === 'ironing') return ['K', 'n'];
  return [];
}

function compute(v: Values, m: Material): ComputeResult {
  const p = readSheet(v, m);
  const steps: Step[] = [];
  const warnings: Warning[] = [];
  const fail = (message: string): ComputeResult => ({ ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message }] });
  const done = (outputs: OutputValue[]): ComputeResult => ({ ok: true, outputs, steps, warnings });

  if (p.mode === 'shearing') {
    const c = p.aClear * p.t;
    const L = p.Lshear > 0 ? p.Lshear : Math.PI * p.Dblank;
    const F = 0.7 * p.UTS * p.t * L;
    const Fs = scaleForce(F);
    steps.push({
      title: '1. Clearance & tool sizes',
      tex:
        `c = a t = ${texNum(p.aClear)}\\times ${texNum(p.t)} = ${texQ(c, 'mm')}\\;\\text{per side}` +
        (p.Lshear > 0
          ? ''
          : `\\\\\\text{blanking: } D_{\\text{die}} = D = ${texQ(p.Dblank, 'mm')}, \\; D_{\\text{punch}} = D - 2c = ${texQ(p.Dblank - 2 * c, 'mm')}\\\\` +
            `\\text{punching: } D_{\\text{punch}} = D = ${texQ(p.Dblank, 'mm')}, \\; D_{\\text{die}} = D + 2c = ${texQ(p.Dblank + 2 * c, 'mm')}`),
      note: 'Blanking: the die sets the part size. Punching (piercing): the punch sets the hole size.',
    });
    steps.push({
      title: '2. Maximum punch force',
      tex:
        `A_{\\text{shear}} = ${p.Lshear > 0 ? 'L\\,t' : '\\pi d\\,t'} = ${texNum(L)}\\times ${texNum(p.t)} = ${texQ(L * p.t, 'mm^2')}\\\\` +
        `F_{\\max} = 0.7\\,\\text{UTS}\\,A_{\\text{shear}} = 0.7\\times ${texNum(p.UTS)}\\times ${texNum(L * p.t)} = ${texScaled(Fs)}`,
      note: `${p.Lshear > 0 ? 'L = entered perimeter.' : 'Sheared length πd.'} Shear strength ≈ 0.7·UTS (F = 0.7·T·L·UTS).`,
    });
    return done([
      { key: 'c', label: 'Clearance per side', symbol: 'c', value: c, unit: 'mm', primary: true },
      { key: 'L', label: 'Sheared length', symbol: 'L', value: L, unit: 'mm' },
      { key: 'F', label: 'Max shearing force', symbol: 'F_{\\max}', value: Fs.value, unit: Fs.unit, primary: true },
      ...(p.Lshear > 0
        ? []
        : [
            { key: 'Dpunch', label: 'Blanking punch diameter', symbol: 'D_{p}', value: p.Dblank - 2 * c, unit: 'mm' },
            { key: 'Ddie', label: 'Punching die diameter', symbol: 'D_{d}', value: p.Dblank + 2 * c, unit: 'mm' },
          ]),
    ]);
  }

  if (p.mode === 'guillotine') {
    const g = guillotineArea(p);
    const Fs = scaleForce(g.F);
    if (p.lambda <= 1e-9) {
      steps.push({
        title: '1. Area sheared at once (flat blade, α = 0°)',
        tex: `A_{\\text{shear}} = L\\,t = ${texNum(p.Lline)}\\times ${texNum(p.t)} = ${texQ(g.A, 'mm^2')}`,
        note: 'With a flat blade the whole length is cut in one go.',
      });
    } else {
      steps.push({
        title: '1. Length in contact & area sheared at one instant',
        tex:
          `l = \\frac{t}{\\tan\\alpha} = \\frac{${texNum(p.t)}}{\\tan ${texNum(p.lambda)}^\\circ} = ${texQ(g.l, 'mm')}\\\\` +
          (g.whole
            ? `l \\ge L \\implies A_{\\text{shear}} = L\\,t = ${texQ(g.A, 'mm^2')}`
            : `A_{\\text{shear}} = t\\,l = \\frac{t^2}{\\tan\\alpha} = \\frac{${texNum(p.t)}^2}{\\tan ${texNum(p.lambda)}^\\circ} = ${texQ(g.A, 'mm^2')}`),
        note: 'An inclined blade shears only the length l = t/tan α at a time, so the force no longer depends on the cut length L.',
      });
    }
    steps.push({
      title: '2. Maximum shearing force & blade stroke',
      tex:
        `F_{\\max} = 0.7\\,\\text{UTS}\\,A_{\\text{shear}} = 0.7\\times ${texNum(p.UTS)}\\times ${texNum(g.A)} = ${texScaled(Fs)} \\;(${texQ(g.F / 9806.65, 'metric tons')})\\\\` +
      `\\text{stroke} = t + L\\tan\\alpha = ${texQ(g.stroke, 'mm')}`,
    });
    const F0 = scaleForce(0.7 * p.UTS * p.Lline * p.t);
    if (p.lambda > 1e-9 && !g.whole) warnings.push({ level: 'info', message: `A flat blade (0°) would need ${fmt(F0.value, 4)} ${F0.unit}: the ${fmt(p.lambda, 3)}° blade cuts the force by ${fmt((1 - g.A / (p.Lline * p.t)) * 100, 3)} % but needs a longer stroke.` });
    return done([
      { key: 'l', label: 'Length in contact', symbol: 'l', value: Number.isFinite(g.l) ? Math.min(g.l, p.Lline) : p.Lline, unit: 'mm' },
      { key: 'A', label: 'Area sheared at once', symbol: 'A_{\\text{shear}}', value: g.A, unit: 'mm²' },
      { key: 'F', label: 'Max shearing force', symbol: 'F_{\\max}', value: Fs.value, unit: Fs.unit, primary: true },
      { key: 'stroke', label: 'Blade stroke', symbol: 's', value: g.stroke, unit: 'mm' },
    ]);
  }

  if (p.mode === 'nesting') {
    if (!(p.Dblank > 0)) return fail('Blank diameter must be positive.');
    const L = nestLayout(p.Dblank, p.sBridge, p.eMargin, p.rows, p.staggered);
    const Ab = (Math.PI * p.Dblank * p.Dblank) / 4;
    const Fb = 0.7 * p.UTS * p.t * Math.PI * p.Dblank;
    const multi = L.rows > 1;
    steps.push({
      title: '1. Strip geometry (unit cell)',
      tex:
        `p = D + s = ${texNum(p.Dblank)} + ${texNum(p.sBridge)} = ${texQ(L.p, 'mm')}\\\\` +
        (multi
          ? (p.staggered
              ? `h = p\\sin 60^\\circ = ${texQ(L.h, 'mm')} \\;(\\text{staggered rows}), \\qquad `
              : `h = p = ${texQ(L.h, 'mm')} \\;(\\text{rows in line}), \\qquad `) +
            `W = 2e + D + (n-1)h = ${texQ(L.W, 'mm')}`
          : `W = 2e + D = 2\\times ${texNum(p.eMargin)} + ${texNum(p.Dblank)} = ${texQ(L.W, 'mm')}`),
      note: 'One pitch of strip (p × W) holds one blank from every row.',
    });
    steps.push({
      title: '2. Scrap',
      tex:
        `A_{\\text{cell}} = p\\,W = ${texQ(L.p * L.W, 'mm^2')}, \\qquad n\\frac{\\pi D^2}{4} = ${texNum(L.rows)}\\times ${texQ(Ab, 'mm^2')}\\\\` +
        `\\text{scrap} = \\frac{A_{\\text{cell}} - n\\pi D^2/4}{A_{\\text{cell}}}\\times 100 = ${texQ(L.scrap, '\\%')}`,
    });
    steps.push({
      title: '3. Blanking force',
      tex: `F = 0.7\\,\\text{UTS}\\,\\pi D t = 0.7\\times ${texNum(p.UTS)}\\times\\pi\\times ${texNum(p.Dblank)}\\times ${texNum(p.t)} = ${texScaled(scaleForce(Fb))} \\;\\text{per blank}, \\qquad n F = ${texScaled(scaleForce(L.rows * Fb))}\\;\\text{per stroke}`,
    });
    if (multi) {
      const one = nestLayout(p.Dblank, p.sBridge, p.eMargin, 1, p.staggered);
      warnings.push({ level: 'info', message: `${L.rows} rows: scrap ${fmt(L.scrap, 3)} % vs ${fmt(one.scrap, 3)} % in a single row.` });
    }
    const Fs = scaleForce(L.rows * Fb);
    return done([
      { key: 'scrap', label: 'Scrap', symbol: '\\text{scrap}', value: L.scrap, unit: '%', primary: true },
      { key: 'util', label: 'Material utilisation', symbol: '\\eta', value: L.utilisation, unit: '%' },
      { key: 'p', label: 'Pitch (feed per stroke)', symbol: 'p', value: L.p, unit: 'mm', primary: true },
      { key: 'W', label: 'Strip width', symbol: 'W', value: L.W, unit: 'mm', primary: true },
      { key: 'perM', label: 'Blanks per metre of strip', symbol: 'N/\\text{m}', value: (L.rows * 1000) / L.p },
      { key: 'F', label: 'Blanking force per stroke', symbol: 'nF', value: Fs.value, unit: Fs.unit },
    ]);
  }

  if (bendModes.includes(p.mode)) {
    const alpha = bendAngle(p);
    const aRad = alpha * DEG;
    const Lb = aRad * (p.Ri + p.kba * p.t);
    const sb = springback(p);
    const isU = p.mode === 'u_bending';
    if (p.mode === 'wipe_bending' && p.alphaBend > 90) {
      warnings.push({ level: 'warn', message: 'A wiping (edge) die can only bend up to 90°; larger bends need a V-die, rotary or cam bender. The animation stops at 90°.' });
    }
    const outputs: OutputValue[] = [{ key: 'BA', label: isU ? 'Bend allowance (each 90° bend)' : 'Bend allowance', symbol: 'L_b', value: Lb, unit: 'mm', primary: true }];
    steps.push({
      title: '1. Bend allowance',
      tex:
        `L_b = \\alpha(R + kT) = ${texNum(aRad)}\\times(${texNum(p.Ri)} + ${texNum(p.kba)}\\times ${texNum(p.t)}) = ${texQ(Lb, 'mm')}` +
        (isU ? `\\\\\\text{two bends: } 2L_b = ${texQ(2 * Lb, 'mm')}` : ''),
      note: p.kba === 0.5 ? 'Ideal case k = 0.5: the neutral axis stays at mid-thickness.' : undefined,
    });
    let F: number;
    if (p.mode === 'roll_bending') {
      F = (p.UTS * p.wBend * p.t * p.t) / p.Wdie;
      steps.push({
        title: '2. Roll force (three-point bending, plastic hinge)',
        tex: `M_p = \\frac{\\text{UTS}\\,L T^2}{4}, \\qquad F = \\frac{4 M_p}{W} = \\frac{\\text{UTS}\\,L T^2}{W} = \\frac{${texNum(p.UTS)}\\times ${texNum(p.wBend)}\\times ${texNum(p.t)}^2}{${texNum(p.Wdie)}} = ${texScaled(scaleForce(F))}`,
        note: 'Upper-bound estimate for the centre roll; W is the span between the two lower rolls.',
      });
    } else {
      const k = p.mode === 'wipe_bending' ? 0.33 : isU ? 0.67 : p.kbf;
      F = (k * p.UTS * p.wBend * p.t * p.t) / p.Wdie;
      steps.push({
        title: '2. Maximum bending force',
        tex: `F_{\\max} = k\\frac{\\text{UTS}\\,L T^2}{W} = ${texNum(k)}\\times\\frac{${texNum(p.UTS)}\\times ${texNum(p.wBend)}\\times ${texNum(p.t)}^2}{${texNum(p.Wdie)}} = ${texScaled(scaleForce(F))}`,
        note: `k = ${p.mode === 'wipe_bending' ? '0.33 (wiping die)' : isU ? '0.67 (U-die)' : `${fmt(k, 3)} (V-die: 1.2–1.33)`}; L = length of bend (sheet width), W = die opening.`,
      });
    }
    const eOut = 1 / ((2 * p.Ri) / p.t + 1);
    const Rmin = p.t * (50 / p.RA - 1);
    steps.push({
      title: '3. Bending strain & minimum bend radius',
      tex:
        `e = \\frac{1}{(2R/T) + 1} = \\frac{1}{2\\times ${texNum(p.Ri)}/${texNum(p.t)} + 1} = ${texNum(eOut)}\\\\` +
        `R_{\\min} = T\\left(\\frac{50}{r} - 1\\right) = ${texNum(p.t)}\\left(\\frac{50}{${texNum(p.RA)}} - 1\\right) ${Rmin < 0 ? '< 0 \\implies R_{\\min} = 0' : `= ${texQ(Rmin, 'mm')}`}`,
      note: `e is the engineering strain of the outer fibre. ${Rmin <= 0 ? 'r ≥ 50 %: the sheet can be folded flat (R_min = 0).' : `R = ${fmt(p.Ri, 4)} mm ${p.Ri >= Rmin ? '≥' : '<'} R_min.`}`,
    });
    steps.push({
      title: '4. Springback',
      tex:
        `\\frac{R_i Y}{E T} = \\frac{${texNum(p.Ri)}\\times ${texNum(p.Y)}}{${texNum(p.E * 1000)}\\times ${texNum(p.t)}} = ${texNum(sb.u)}\\\\` +
        `\\frac{R_i}{R_f} = 4\\left(\\frac{R_i Y}{E T}\\right)^3 - 3\\left(\\frac{R_i Y}{E T}\\right) + 1 = ${texNum(sb.ratio)} \\implies R_f = ${Number.isFinite(sb.Rf) ? texQ(sb.Rf, 'mm') : '\\infty'}\\\\` +
        `K_s = \\frac{\\alpha_f}{\\alpha_i} = \\frac{(2R_i/T) + 1}{(2R_f/T) + 1} = ${texNum(sb.Ks)}, \\qquad \\alpha_f = K_s\\alpha_i = ${texQ(sb.alphaFinal, '^\\circ')}, \\qquad \\Delta\\alpha = ${texQ(sb.dAlpha, '^\\circ')}` +
        (sb.Ks > 0.05 ? `\\\\\\text{for a final angle of } ${texQ(alpha, '^\\circ')}: \\quad \\alpha_i = \\frac{\\alpha}{K_s} = ${texQ(alpha / sb.Ks, '^\\circ')}` : ''),
      note: `K_s = 1 means no springback. The bend allowance of the neutral axis is unchanged. Overbend by Δα (or bottom/coin the bend) to compensate.${isU ? ' Each of the two 90° bends springs back by Δα.' : ''}`,
    });
    if (!Number.isFinite(sb.Rf) || sb.ratio <= 0.05) {
      warnings.push({ level: 'warn', message: 'R_i Y/(E T) is so large that the bend is (almost) fully elastic: the sheet springs back nearly flat. Use a smaller radius.' });
    }
    if (p.Ri < Rmin) warnings.push({ level: 'warn', message: `R = ${fmt(p.Ri, 3)} mm < R_min = ${fmt(Rmin, 3)} mm: the outer surface is likely to crack (outer-fibre strain e = ${fmt(eOut, 3)}).` });
    const Fs = scaleForce(F);
    outputs.push(
      { key: 'F', label: p.mode === 'roll_bending' ? 'Centre-roll force (estimate)' : 'Max bending force', symbol: 'F_{\\max}', value: Fs.value, unit: Fs.unit, primary: true },
      { key: 'Rf', label: 'Radius after springback', symbol: 'R_f', value: sb.Rf, unit: 'mm', primary: true },
      { key: 'Ks', label: 'Springback factor', symbol: 'K_s', value: sb.Ks, primary: true },
      { key: 'af', label: 'Angle after springback', symbol: '\\alpha_f', value: sb.alphaFinal, unit: '°' },
      { key: 'dAlpha', label: 'Springback angle', symbol: '\\Delta\\alpha', value: sb.dAlpha, unit: '°' },
      ...(sb.Ks > 0.05 ? [{ key: 'aOver', label: `Bend in the die to keep ${fmt(alpha, 4)}°`, symbol: '\\alpha/K_s', value: alpha / sb.Ks, unit: '°' }] : []),
      { key: 'e', label: 'Outer-fibre engineering strain', symbol: 'e', value: eOut },
      { key: 'Rmin', label: 'Minimum bend radius', symbol: 'R_{\\min}', value: Math.max(0, Rmin), unit: 'mm' },
    );
    return done(outputs);
  }

  if (p.mode === 'beading') {
    const Ri = p.Dcav / 2 - p.t;
    if (!(Ri > 0)) return fail('The die cavity diameter must be larger than 2T (the bead inner radius R_i = D/2 − T must be positive).');
    const sb = springback(p, Ri, 180);
    if (!Number.isFinite(sb.Rf)) return fail('R_i Y/(E T) is so large that the bead springs back completely flat.');
    const OD = 2 * sb.Rf + 2 * p.t;
    steps.push({
      title: '1. Bead inner radius',
      tex: `R_i = \\frac{D}{2} - T = \\frac{${texNum(p.Dcav)}}{2} - ${texNum(p.t)} = ${texQ(Ri, 'mm')}`,
      note: 'The sheet is pressed against the die cavity, so its outer surface has the cavity radius D/2.',
    });
    steps.push({
      title: '2. Springback',
      tex:
        `\\frac{R_i Y}{E T} = \\frac{${texNum(Ri)}\\times ${texNum(p.Y)}}{${texNum(p.E * 1000)}\\times ${texNum(p.t)}} = ${texNum(sb.u)}\\\\` +
        `\\frac{R_i}{R_f} = 4\\left(\\frac{R_i Y}{E T}\\right)^3 - 3\\left(\\frac{R_i Y}{E T}\\right) + 1 = ${texNum(sb.ratio)} \\implies R_f = \\frac{${texNum(Ri)}}{${texNum(sb.ratio)}} = ${texQ(sb.Rf, 'mm')}\\\\` +
        `K_s = \\frac{(2R_i/T) + 1}{(2R_f/T) + 1} = ${texNum(sb.Ks)}`,
    });
    steps.push({
      title: '3. Outside diameter after unloading',
      tex: `\\text{OD} = 2R_f + 2T = 2\\times ${texNum(sb.Rf)} + 2\\times ${texNum(p.t)} = ${texQ(OD, 'mm')}`,
      note: `Loaded the outside diameter was D = ${fmt(p.Dcav, 4)} mm; it grows by ${fmt(OD - p.Dcav, 3)} mm on unloading.`,
    });
    return done([
      { key: 'Ri', label: 'Bead inner radius (loaded)', symbol: 'R_i', value: Ri, unit: 'mm' },
      { key: 'Rf', label: 'Inner radius after springback', symbol: 'R_f', value: sb.Rf, unit: 'mm', primary: true },
      { key: 'OD', label: 'Outside diameter after springback', symbol: '\\text{OD}', value: OD, unit: 'mm', primary: true },
      { key: 'Ks', label: 'Springback factor', symbol: 'K_s', value: sb.Ks },
    ]);
  }

  if (p.mode === 'ironing') {
    if (!(p.tIron > 0 && p.tIron < p.t)) return fail('The wall thickness after ironing must be positive and smaller than the wall thickness before.');
    const ir = ironing(p);
    const Fs = scaleForce(ir.F);
    steps.push({
      title: '1. Wall areas, reduction & true strain',
      tex:
        `A_0 = \\pi(D_p + T_0)T_0 = ${texQ(ir.A0, 'mm^2')}, \\qquad A_f = \\pi(D_p + T_f)T_f = ${texQ(ir.A1, 'mm^2')}\\\\` +
        `r = \\frac{T_0 - T_f}{T_0} = ${texQ(ir.red, '\\%')}, \\qquad \\varepsilon = \\ln\\frac{A_0}{A_f} = ${texNum(ir.eps)}`,
      note: 'The cup wall is treated as a tube drawn through the ironing ring; the punch fixes the inner diameter.',
    });
    steps.push({
      title: '2. Cup height after ironing (volume constancy)',
      tex: `A_0 H_0 = A_f H_f \\implies H_f = H_0\\frac{A_0}{A_f} = ${texNum(p.Hcup0)}\\times\\frac{${texNum(ir.A0)}}{${texNum(ir.A1)}} = ${texQ(ir.H1, 'mm')}`,
      note: 'The cup becomes longer because the volume of the metal is constant.',
    });
    steps.push({
      title: '3. Ironing force (ideal)',
      tex:
        `\\bar{Y} = \\frac{K\\varepsilon^n}{n+1} = ${texQ(ir.Ybar, 'MPa')}, \\qquad \\sigma = \\bar{Y}\\varepsilon = ${texQ(ir.sigma, 'MPa')}\\\\` +
        `F = \\sigma A_f = ${texNum(ir.sigma)}\\times ${texNum(ir.A1)} = ${texScaled(Fs)}`,
      note: 'Same ideal (frictionless) model as wire drawing, F = Ȳ·ε·A_f; friction and redundant work raise the real force.',
    });
    if (ir.eps > p.n + 1) warnings.push({ level: 'warn', message: `ε = ${fmt(ir.eps, 3)} > n + 1 = ${fmt(p.n + 1, 3)}: the ironing stress would exceed the flow stress of the ironed wall — the cup would tear. Iron in several rings.` });
    return done([
      { key: 'r', label: 'Wall-thickness reduction', symbol: 'r', value: ir.red, unit: '%' },
      { key: 'eps', label: 'True strain', symbol: '\\varepsilon', value: ir.eps },
      { key: 'H1', label: 'Cup height after ironing', symbol: 'H_f', value: ir.H1, unit: 'mm', primary: true },
      { key: 'Ybar', label: 'Average flow stress', symbol: '\\bar{Y}', value: ir.Ybar, unit: 'MPa' },
      { key: 'F', label: 'Ironing force (ideal)', symbol: 'F', value: Fs.value, unit: Fs.unit, primary: true },
    ]);
  }

  if (p.mode === 'stretch_forming') {
    if (!(p.l1s > p.l0s)) return fail('The stretched length l must be larger than the initial length l₀.');
    const eps = Math.log(p.l1s / p.l0s);
    const Yf = p.K * Math.pow(eps, p.n);
    const tNow = p.t * (p.l0s / p.l1s);
    const F = p.wS * tNow * Yf;
    steps.push({
      title: '1. Strain, flow stress & stretching force',
      tex:
        `\\varepsilon = \\ln\\frac{l}{l_0} = ${texNum(eps)}, \\qquad Y_f = K\\varepsilon^n = ${texQ(Yf, 'MPa')}\\\\` +
        `t = t_0\\frac{l_0}{l} = ${texQ(tNow, 'mm')} \\;(\\text{width constant}), \\qquad F = L\\,t\\,Y_f = ${texNum(p.wS)}\\times ${texNum(tNow)}\\times ${texNum(Yf)} = ${texScaled(scaleForce(F))}`,
      note: 'Groover: F = L t Y_f with L the sheet dimension perpendicular to the stretch direction and t the instantaneous thickness.',
    });
    if (eps > p.n) warnings.push({ level: 'warn', message: `ε = ${fmt(eps, 3)} > n = ${fmt(p.n, 3)}: the sheet would neck under pure tension (uniform-strain limit ε = n).` });
    const Fs = scaleForce(F);
    return done([
      { key: 'eps', label: 'True strain', symbol: '\\varepsilon', value: eps, primary: true },
      { key: 'Yf', label: 'Flow stress', symbol: 'Y_f', value: Yf, unit: 'MPa' },
      { key: 't', label: 'Thickness after stretching', symbol: 't', value: tNow, unit: 'mm' },
      { key: 'F', label: 'Stretching force', symbol: 'F', value: Fs.value, unit: Fs.unit, primary: true },
    ]);
  }

  if (p.mode === 'hydroforming') {
    const A = (Math.PI * p.Db * p.Db) / 4;
    const F = p.pForm * A;
    steps.push({
      title: '1. Press force on the fluid cell / rubber pad',
      tex: `A = \\frac{\\pi D_0^2}{4} = ${texQ(A, 'mm^2')}, \\qquad F = p A = ${texNum(p.pForm)}\\times ${texNum(A)} = ${texScaled(scaleForce(F))}`,
      note: 'The fluid pressure acts on the whole blank area; the press must hold the chamber closed against it.',
    });
    const Fs = scaleForce(F);
    return done([
      { key: 'A', label: 'Pressurized area', symbol: 'A', value: A, unit: 'mm²' },
      { key: 'F', label: 'Required press force', symbol: 'F', value: Fs.value, unit: Fs.unit, primary: true },
      { key: 'DR', label: 'Diameter ratio', symbol: 'D_0/D_p', value: p.Db / p.Dp },
    ]);
  }

  if (p.mode === 'spinning') {
    const a = p.alphaCone * DEG;
    const tf = p.t * Math.sin(a);
    const eps = Math.log(p.t / tf);
    const u = (p.K * Math.pow(eps, p.n + 1)) / (p.n + 1);
    const Ft = u * p.t * p.fSpin * Math.sin(a);
    const red = (1 - tf / p.t) * 100;
    steps.push({
      title: '1. Sine law & thickness strain',
      tex: `t_f = t_0\\sin\\alpha = ${texNum(p.t)}\\sin ${texNum(p.alphaCone)}^\\circ = ${texQ(tf, 'mm')}, \\qquad \\varepsilon = \\ln\\frac{t_0}{t_f} = ${texNum(eps)}, \\qquad r = ${texQ(red, '\\%')}`,
    });
    steps.push({
      title: '2. Tangential roller force',
      tex: `u = \\frac{K\\varepsilon^{n+1}}{n+1} = ${texQ(u, 'MJ/m^3')}, \\qquad F_t = u\\,t_0\\,f\\sin\\alpha = ${texNum(u)}\\times ${texNum(p.t)}\\times ${texNum(p.fSpin)}\\times ${texNum(Math.sin(a))} = ${texScaled(scaleForce(Ft))}`,
      note: 'Kalpakjian; the blank diameter stays the same in shear spinning.',
    });
    if (red > 80) warnings.push({ level: 'warn', message: `Thickness reduction ${fmt(red, 3)} % per pass is very large; most metals need α ≥ ~30° (r ≤ 50 %) or several passes.` });
    const Fs = scaleForce(Ft);
    return done([
      { key: 'tf', label: 'Wall thickness of the cone', symbol: 't_f', value: tf, unit: 'mm', primary: true },
      { key: 'r', label: 'Thickness reduction', symbol: 'r', value: red, unit: '%' },
      { key: 'eps', label: 'True strain', symbol: '\\varepsilon', value: eps },
      { key: 'Ft', label: 'Tangential force', symbol: 'F_t', value: Fs.value, unit: Fs.unit, primary: true },
    ]);
  }

  if (p.mode === 'fld') {
    const e1 = num(v, 'e1Maj');
    const e2 = num(v, 'e2Min');
    const fld0 = num(v, 'fld0');
    const ie = num(v, 'erichsenI');
    const flc = (m2: number) => (m2 < 0 ? fld0 - 0.85 * m2 : fld0 + 0.55 * m2);
    const e1Limit = flc(e2);
    const margin = e1Limit - e1;
    const eps1 = Math.log(1 + e1 / 100);
    const eps2 = Math.log(1 + e2 / 100);
    const eps3 = -(eps1 + eps2);
    const thinPct = (1 - Math.exp(eps3)) * 100;
    const pathLabel =
      e2 < -3 ? 'Deep drawing: tension in one direction, compression in the other (e₂ < 0).' : e2 <= 3 ? 'Plane-strain stretching (e₂ ≈ 0).' : 'Stretching in both directions (e₂ > 0).';
    steps.push({
      title: '1. Forming-Limit Curve (FLC) & Keeler–Goodwin criterion',
      tex:
        `e_{1,\\text{FLC}}(e_2 = ${texNum(e2)}\\%) = ${texQ(e1Limit, '\\%')} \\qquad (\\text{FLD}_0 = ${texQ(fld0, '\\%')})\\\\` +
        `\\text{safety margin} = e_{1,\\text{FLC}} - e_1 = ${texQ(margin, '\\%')} \\qquad \\text{(Erichsen cup depth } I_E = ${texQ(ie, 'mm')}\\text{)}`,
      note: 'Stamping strains below 0.9·e₁,FLC lie inside the safe forming window; above e₁,FLC localized necking/tearing occurs.',
    });
    steps.push({
      title: '2. Thickness strain (volume constancy)',
      tex:
        `\\varepsilon_1 = \\ln\\left(1 + \\frac{${texNum(e1)}}{100}\\right) = ${texNum(eps1)}, \\quad \\varepsilon_2 = \\ln\\left(1 + \\frac{${texNum(e2)}}{100}\\right) = ${texNum(eps2)}\\\\` +
        `\\varepsilon_3 = -(\\varepsilon_1 + \\varepsilon_2) = ${texNum(eps3)} \\implies ${thinPct < 0 ? '\\text{thickening}' : '\\text{thinning}'} = ${texQ(Math.abs(thinPct), '\\%')}`,
      note: pathLabel,
    });
    if (margin < 0) warnings.push({ level: 'warn', message: `Major strain e₁ = ${fmt(e1, 3)} % exceeds the forming limit (${fmt(e1Limit, 3)} %): necking or fracture expected.` });
    else if (margin < 0.1 * e1Limit) warnings.push({ level: 'info', message: `Operating in the marginal zone (margin ${fmt(margin, 2)} % < 10 % of FLC).` });
    return done([
      { key: 'e1Lim', label: 'Forming limit e₁,FLC', symbol: 'e_{1,\\text{FLC}}', value: e1Limit, unit: '%', primary: true },
      { key: 'margin', label: 'Safety margin (FLC − e₁)', symbol: '\\Delta e_1', value: margin, unit: '%', primary: true },
      { key: 'thin', label: 'Wall thinning (−ΔT/T₀)', symbol: '\\%\\Delta T', value: thinPct, unit: '%', primary: true },
      { key: 'eps3', label: 'True thickness strain', symbol: '\\varepsilon_3', value: eps3 },
    ]);
  }

  // Deep drawing
  if (!(p.Db > p.Dp && p.Dp > 0)) return fail('Blank diameter D₀ must be greater than punch diameter D_p.');
  if (!(p.R0 > 0 && p.R45 > 0 && p.R90 > 0)) return fail('The strain ratios R₀, R₄₅ and R₉₀ must be positive.');
  const dr = drawability(p);
  const DR = p.Db / p.Dp;
  const r = ((p.Db - p.Dp) / p.Db) * 100;
  const tD = (p.t / p.Db) * 100;
  const Hcup = (p.Db * p.Db - p.Dp * p.Dp) / (4 * p.Dp);
  const F = Math.PI * p.Dp * p.t * p.UTS * (DR - 0.7);
  const Dh = p.Dp + 2.2 * p.t + 2 * p.Rd;
  const Fh = 0.015 * p.Y * Math.PI * Math.max(0, p.Db * p.Db - Dh * Dh);
  steps.push({
    title: '1. Drawing ratio, reduction, thickness ratio & cup height',
    tex:
      `\\frac{D_0}{D_p} = ${texNum(DR)}, \\qquad r = \\frac{D_0 - D_p}{D_0} = ${texQ(r, '\\%')}, \\qquad \\frac{T}{D_0} = ${texQ(tD, '\\%')}\\\\` +
      `\\frac{\\pi D_0^2}{4} = \\frac{\\pi D_p^2}{4} + \\pi D_p H \\implies ` +
      (p.fromHeight
        ? `D_0 = \\sqrt{D_p^2 + 4 D_p H} = \\sqrt{${texNum(p.Dp)}^2 + 4\\times ${texNum(p.Dp)}\\times ${texNum(Hcup)}} = ${texQ(p.Db, 'mm')}`
        : `H = \\frac{D_0^2 - D_p^2}{4 D_p} = ${texQ(Hcup, 'mm')}`),
    note: `${p.fromHeight ? 'Blank diameter' : 'Cup height'} from surface-area constancy (no thinning, no earing).`,
  });
  steps.push({
    title: '2. Maximum punch force & blank-holder force',
    tex:
      `F_{\\max} = \\pi D_p T\\,(\\text{UTS})\\left(\\frac{D_0}{D_p} - 0.7\\right) = \\pi\\times ${texNum(p.Dp)}\\times ${texNum(p.t)}\\times ${texNum(p.UTS)}\\times(${texNum(DR)} - 0.7) = ${texScaled(scaleForce(F))}\\\\` +
      (Dh < p.Db
        ? `F_h = 0.015\\,Y\\pi\\left[D_0^2 - (D_p + 2.2T + 2R_d)^2\\right] = 0.015\\times ${texNum(p.Y)}\\times\\pi\\left[${texNum(p.Db)}^2 - ${texNum(Dh)}^2\\right] = ${texScaled(scaleForce(Fh))}`
        : `D_p + 2.2T + 2R_d = ${texQ(Dh, 'mm')} \\ge D_0 = ${texQ(p.Db, 'mm')} \\implies F_h = 0`),
    note: Dh < p.Db ? 'Blank-holder force: Groover estimate.' : 'The die radius takes up the whole flange: no flat ring is left for the blankholder to press on.',
  });
  steps.push({
    title: '3. Deep drawability (normal anisotropy)',
    tex:
      `\\bar{R} = \\frac{R_0 + 2R_{45} + R_{90}}{4} = \\frac{${texNum(p.R0)} + 2\\times ${texNum(p.R45)} + ${texNum(p.R90)}}{4} = ${texNum(dr.Rbar)}\\\\` +
      (p.ldrGiven
        ? `\\text{LDR} = ${texNum(dr.LDR)} \\;(\\text{chart}; \\text{ fit } 2.3\\bar{R}^{0.14} = ${texNum(dr.LDRfit)})\\\\`
        : `\\text{LDR} = 2.3\\bar{R}^{0.14} = 2.3\\times ${texNum(dr.Rbar)}^{0.14} = ${texNum(dr.LDR)}\\\\`) +
      `\\text{LDR} = \\frac{D_0}{D_p} \\implies D_{p,\\min} = \\frac{D_0}{\\text{LDR}} = ${texQ(dr.Dpmin, 'mm')}, \\qquad D_{0,\\max} = \\text{LDR}\\,D_p = ${texQ(dr.D0max, 'mm')}`,
    note: 'R = ε_w/ε_t (width strain / thickness strain of a tensile strip). A higher R̄ resists thinning, so deeper cups can be drawn.',
  });
  steps.push({
    title: '4. Planar anisotropy (earing)',
    tex: `\\Delta R = \\frac{R_0 - 2R_{45} + R_{90}}{2} = \\frac{${texNum(p.R0)} - 2\\times ${texNum(p.R45)} + ${texNum(p.R90)}}{2} = ${texNum(dr.dR)}`,
    note: Math.abs(dr.dR) < 1e-9 ? 'ΔR = 0: no ears.' : `ΔR ${dr.dR > 0 ? '> 0: ears form at 0° and 90° to the rolling direction' : '< 0: ears form at 45° to the rolling direction'} (4 ears).`,
  });
  const noHolder = p.Db - p.Dp < 5 * p.t;
  steps.push({
    title: '5. Is a blankholder needed?',
    tex: `D_0 - D_p = ${texQ(p.Db - p.Dp, 'mm')} \\; ${noHolder ? '<' : '\\ge'} \\; 5T = ${texQ(5 * p.t, 'mm')}`,
    note: noHolder ? 'Can be drawn without a blankholder (D₀ − D_p < 5T).' : 'A blankholder is needed to prevent wrinkling of the flange.',
  });
  if (DR > dr.LDR) warnings.push({ level: 'warn', message: `D₀/D_p = ${fmt(DR, 3)} > LDR = ${fmt(dr.LDR, 3)}: the cup wall will tear in one draw — use a punch of at least ${fmt(dr.Dpmin, 4)} mm or redraw.` });
  else warnings.push({ level: 'info', message: `Feasible in one draw: D₀/D_p = ${fmt(DR, 3)} ≤ LDR = ${fmt(dr.LDR, 3)}.` });
  if (Math.abs(dr.dR) > 1e-9) warnings.push({ level: 'info', message: `ΔR = ${fmt(dr.dR, 3)} ≠ 0: ears will form ${dr.dR > 0 ? 'at 0° and 90°' : 'at 45°'} to the rolling direction (trim allowance needed).` });
  if (tD < 1) warnings.push({ level: 'warn', message: `T/D₀ = ${fmt(tD, 3)} % < 1 %: thin blank, wrinkling is likely (a blank holder is essential).` });
  const Fs = scaleForce(F);
  const Fhs = scaleForce(Fh);
  return done([
    ...(p.fromHeight ? [{ key: 'D0', label: 'Blank diameter', symbol: 'D_0', value: p.Db, unit: 'mm', primary: true }] : []),
    { key: 'DR', label: 'Drawing ratio D₀/D_p', symbol: 'D_0/D_p', value: DR, primary: true },
    { key: 'LDR', label: 'Limiting drawing ratio', symbol: '\\text{LDR}', value: dr.LDR, primary: true },
    { key: 'F', label: 'Max punch force', symbol: 'F_{\\max}', value: Fs.value, unit: Fs.unit, primary: true },
    { key: 'H', label: 'Cup height', symbol: 'H', value: Hcup, unit: 'mm', primary: true },
    { key: 'Rbar', label: 'Average strain ratio', symbol: '\\bar{R}', value: dr.Rbar },
    { key: 'dR', label: 'Planar anisotropy', symbol: '\\Delta R', value: dr.dR },
    { key: 'Dpmin', label: 'Smallest punch (cup) diameter', symbol: 'D_{p,\\min}', value: dr.Dpmin, unit: 'mm' },
    { key: 'D0max', label: 'Largest blank for this punch', symbol: 'D_{0,\\max}', value: dr.D0max, unit: 'mm' },
    { key: 'r', label: 'Reduction', symbol: 'r', value: r, unit: '%' },
    { key: 'tD', label: 'Thickness-to-diameter ratio', symbol: 'T/D_0', value: tD, unit: '%' },
    { key: 'Fh', label: 'Blank-holder force', symbol: 'F_h', value: Fhs.value, unit: Fhs.unit },
  ]);
}

function charts(v: Values, m: Material): ChartSpec[] {
  const p = readSheet(v, m);
  if (!compute(v, m).ok) return [];
  const ksChart = (RiNow: number): ChartSpec => {
    const rts = linspace(1, 20, 60);
    return {
      id: 'sheet-ks',
      title: 'Springback Factor K_s vs. R/T (K_s = 1: no springback)',
      xLabel: 'R_i / T',
      yLabel: 'K_s = α_f / α_i',
      series: [{ label: 'K_s(R/T)', points: rts.map((rt) => [rt, Math.max(0, springback(p, rt * p.t).Ks)]) }],
      marker: [RiNow / p.t, Math.max(0, springback(p, RiNow).Ks)],
    };
  };
  if (p.mode === 'deep_drawing') {
    const dr = drawability(p);
    const drs = linspace(1.1, Math.max(2.6, dr.LDR + 0.3), 60);
    const f = (x: number) => (Math.PI * p.Dp * p.t * p.UTS * (x - 0.7)) / 1000;
    const rb = linspace(0.1, 6, 80);
    return [
      {
        id: 'sheet-dd-force',
        title: 'Deep-Drawing Punch Force vs. Drawing Ratio',
        xLabel: 'Drawing ratio D₀ / D_p',
        yLabel: 'Punch force F (kN)',
        series: [
          { label: 'F(D₀/D_p)', points: drs.map((x) => [x, f(x)]) },
          { label: `LDR = ${fmt(dr.LDR, 3)}`, points: [[dr.LDR, 0], [dr.LDR, f(drs[drs.length - 1])]], dashed: true },
        ],
        marker: [p.Db / p.Dp, f(p.Db / p.Dp)],
      },
      {
        id: 'sheet-ldr',
        title: 'Limiting Drawing Ratio vs. Average Strain Ratio (LDR = 2.3 R̄^0.14)',
        xLabel: 'Average strain ratio R̄',
        yLabel: 'LDR',
        series: [{ label: 'LDR(R̄)', points: rb.map((x) => [x, 2.3 * Math.pow(x, 0.14)]) }],
        marker: [dr.Rbar, dr.LDR],
      },
    ];
  }
  if (p.mode === 'ironing') {
    const ts = linspace(0.45 * p.t, 0.99 * p.t, 60);
    return [
      {
        id: 'sheet-iron',
        title: 'Ironing Force vs. Wall Thickness After Ironing',
        xLabel: 'T_f (mm)',
        yLabel: 'Force F (kN)',
        series: [{ label: 'F = Ȳ ε A_f', points: ts.map((t1) => [t1, ironing(p, t1).F / 1000]) }],
        marker: [p.tIron, ironing(p).F / 1000],
      },
    ];
  }
  if (bendModes.includes(p.mode)) {
    const rs = linspace(Math.max(0.1, p.t * 0.25), p.t * 30, 60);
    return [
      {
        id: 'sheet-springback',
        title: 'Springback Angle vs. Relative Bend Radius R/T',
        xLabel: 'R / T',
        yLabel: 'Springback Δα (°)',
        series: [{ label: 'Δα(R/T)', points: rs.map((ri) => [ri / p.t, springback(p, ri).dAlpha]) }],
        marker: [p.Ri / p.t, springback(p).dAlpha],
      },
      ksChart(p.Ri),
    ];
  }
  if (p.mode === 'beading') {
    const Ri = p.Dcav / 2 - p.t;
    const ds = linspace(Math.max(2.2 * p.t, p.Dcav * 0.4), p.Dcav * 2, 60);
    const od = (D: number) => {
      const sb = springback(p, D / 2 - p.t, 180);
      return Number.isFinite(sb.Rf) ? 2 * sb.Rf + 2 * p.t : NaN;
    };
    return [
      {
        id: 'sheet-bead',
        title: 'Bead Outside Diameter: Loaded (D) vs. After Springback',
        xLabel: 'Die cavity diameter D (mm)',
        yLabel: 'Outside diameter (mm)',
        series: [
          { label: 'after springback OD', points: ds.map((D) => [D, od(D)] as [number, number]).filter(([, y]) => Number.isFinite(y)) },
          { label: 'loaded (= D)', points: [[ds[0], ds[0]], [ds[ds.length - 1], ds[ds.length - 1]]], dashed: true },
        ],
        marker: [p.Dcav, od(p.Dcav)],
      },
      ksChart(Ri),
    ];
  }
  if (p.mode === 'guillotine') {
    const as = linspace(0, Math.max(20, p.lambda * 1.5), 80);
    const F = (a: number) => guillotineArea({ ...p, lambda: a }).F / 1000;
    return [
      {
        id: 'sheet-guillotine',
        title: 'Shearing Force vs. Blade Angle',
        xLabel: 'Blade angle α (°)',
        yLabel: 'Force F (kN)',
        series: [{ label: 'F = 0.7 UTS A_shear', points: as.map((a) => [a, F(a)]) }],
        marker: [p.lambda, F(p.lambda)],
      },
    ];
  }
  if (p.mode === 'nesting') {
    const ns = [1, 2, 3, 4, 5, 6];
    const sc = (n: number, st: boolean) => nestLayout(p.Dblank, p.sBridge, p.eMargin, n, st).scrap;
    return [
      {
        id: 'sheet-nest',
        title: 'Scrap vs. Number of Rows',
        xLabel: 'Rows of blanks n',
        yLabel: 'Scrap (%)',
        series: [
          { label: 'staggered (60°)', points: ns.map((n) => [n, sc(n, true)]) },
          { label: 'in line', points: ns.map((n) => [n, sc(n, false)]), dashed: true },
        ],
        marker: [p.rows, sc(p.rows, p.staggered)],
      },
    ];
  }
  if (p.mode === 'stretch_forming') {
    const ls = linspace(p.l0s * 1.001, Math.max(p.l1s * 1.3, p.l0s * 1.4), 60);
    const F = (l: number) => (p.wS * p.t * (p.l0s / l) * p.K * Math.pow(Math.log(l / p.l0s), p.n)) / 1000;
    return [
      {
        id: 'sheet-stretch',
        title: 'Stretching Force vs. Stretched Length',
        xLabel: 'Stretched length l (mm)',
        yLabel: 'Force F (kN)',
        series: [{ label: 'F = L t Y_f', points: ls.map((l) => [l, F(l)]) }],
        marker: [p.l1s, F(p.l1s)],
      },
    ];
  }
  if (p.mode === 'spinning') {
    const as = linspace(10, 85, 60);
    return [
      {
        id: 'sheet-spin',
        title: 'Shear Spinning: Wall Thickness vs. Cone Half-Angle',
        xLabel: 'Cone half-angle α (°)',
        yLabel: 'Wall thickness t_f (mm)',
        series: [{ label: 't_f = t₀ sin α', points: as.map((a) => [a, p.t * Math.sin(a * DEG)]) }],
        marker: [p.alphaCone, p.t * Math.sin(p.alphaCone * DEG)],
      },
    ];
  }
  if (p.mode === 'shearing') {
    const ts = linspace(0.1, Math.max(6, p.t * 2.5), 50);
    const L = p.Lshear > 0 ? p.Lshear : Math.PI * p.Dblank;
    return [
      {
        id: 'sheet-shear-force',
        title: 'Shearing Force vs. Sheet Thickness',
        xLabel: 'Sheet thickness t (mm)',
        yLabel: 'Force F (kN)',
        series: [{ label: 'F = 0.7 UTS t L', points: ts.map((th) => [th, (0.7 * p.UTS * th * L) / 1000]) }],
        marker: [p.t, (0.7 * p.UTS * p.t * L) / 1000],
      },
    ];
  }
  if (p.mode === 'fld') {
    const e1 = num(v, 'e1Maj');
    const e2 = num(v, 'e2Min');
    const fld0 = num(v, 'fld0');
    const flc = (m2: number) => (m2 < 0 ? fld0 - 0.85 * m2 : fld0 + 0.55 * m2);
    const e2s = linspace(-35, 50, 70);
    return [
      {
        id: 'sheet-fld',
        title: 'Forming-Limit Diagram (Keeler–Goodwin FLC)',
        xLabel: 'Minor surface strain e₂ (%)',
        yLabel: 'Major surface strain e₁ (%)',
        series: [
          { label: 'Failure limit (FLC)', points: e2s.map((x) => [x, flc(x)]) },
          { label: 'Safe window (0.9 FLC)', points: e2s.map((x) => [x, 0.9 * flc(x)]), dashed: true },
        ],
        marker: [e2, e1],
      },
    ];
  }
  return [];
}

function SheetView({ values, material, progress, result }: ViewProps) {
  const [strain, setStrain] = useState(false);
  if (!result.ok) return <div className="view-empty">{tr('Adjust sheet-metal parameters to preview the simulation.')}</div>;
  const p = readSheet(values, material);
  const d = sheetDrawing(p, values, progress, strain, result);
  const named = usesMaterial(sheetModule, values);
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={getMetalPalette(material, false)} shapes={d.shapes} label={`Sheet metal ${p.mode.replace(/_/g, ' ')}${named ? ` of ${material.name}` : ''}`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={named ? [['Material', material.name], ...d.hud] : d.hud} />
      {d.eMax !== undefined && <ContourBar show={strain} onToggle={() => setStrain((v) => !v)} current={d.strainNote} max={d.eMax} />}
    </div>
  );
}

/** Result of the last inputs: the animation asks for the same one in every frame. */
let last: { v: Values; m: Material; r: ComputeResult } | undefined;
const solved = (v: Values, m: Material): ComputeResult => {
  if (!last || last.v !== v || last.m !== m) last = { v, m, r: compute(v, m) };
  return last.r;
};

export const sheetModule: ProcessModule = {
  id: 'sheet',
  name: 'Sheet Metal Forming (Shearing, Blank Layout, Bending, Beading, Deep Drawing, Ironing, Stretching & Spinning)',
  category: 'sheet',
  chapter: 'Sheet Metal Forming',
  summary:
    'Punch force F = 0.7·UTS·A_shear for blanking/punching and straight-blade shearing (blade angle: A = t²/tan α), ' +
    'clearance and punch/die sizes, blank layout scrap % (single and multiple rows); bend allowance L_b = α(R + kT), bending strain and minimum bend radius ' +
    'R = T(50/r − 1), bending force F = k·UTS·L·T²/W (V-die, U-die, wiping die, three-roll), springback R_i/R_f and factor K_s, bead outside diameter after ' +
    'springback; deep drawing force, R̄, ΔR (earing), LDR = 2.3 R̄^0.14 and the no-blankholder check; ironing (wall thinning, cup height, ideal force); ' +
    'stretch forming F = L·t·Y_f; hydroforming press force; shear spinning (sine law t_f = t₀ sin α).',
  inputs,
  materialProps,
  defaultMaterial: 'al5052o',
  starts: {
    shearing: { values: { aClear: 0.045 } }, // soft aluminium
    guillotine: { values: { lambda: 2 } }, // steeper blades push a wide sheet aside
    roll_bending: { values: { t: 6, Ri: 300, wBend: 1000, Wdie: 200 } }, // a plate, bent far wider than the rolls
  },
  compute,
  duration: () => 5,
  charts,
  hasSolid: (v) => hasSheetSolid(str(v, 'mode')),
  solid: (v, m, progress, opts) => sheetSolid(readSheet(v, m), v, progress, opts, solved(v, m)),
  practice: (op) => ({
    keep: ['kbf', 'kba'],
    silent: ['blankFrom'],
    ...(op === 'roll_bending' && { ask: ['BA', 'Rf', 'Ks'] }),
    ...(op === 'u_bending' && { facts: [{ label: 'Bending-force factor', symbol: 'k', value: 0.67, for: ['F'] }] }),
    ...(op === 'wipe_bending' && { facts: [{ label: 'Bending-force factor', symbol: 'k', value: 0.33, for: ['F'] }] }),
  }),
  View: SheetView,
};
