import type {
  ChartSpec,
  ComputeResult,
  InputField,
  OutputValue,
  ProcessModule,
  Step,
  Values,
  ViewProps,
  Warning,
} from '../../core/types';
import { fmt, scaleForce, scalePower, texNum, texQ, texScaled } from '../../core/format';
import { linspace } from '../../core/numeric';
import { num, str, usesMaterial } from '../../core/values';
import type { Material, MaterialPropKey } from '../../materials/materials';
import { getMetalPalette } from '../../core/colormap';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { W as MACH_W, machiningDrawing, type EconInputs } from './draw';
import { machiningSolid } from './solid';
import { passFrame, passTime } from './scene';
import { isMilling, readMach, solveMachining, speedDiameter, usesDavg, type MachMode, type MachParams, type PassPlan } from './model';
import { tr } from '../../i18n';

/**
 * Machining (Kalpakjian Ch. 8).
 *   turning   V = πD_avg N (mean diameter; πD₀N is the largest speed), D_avg = (D₀ + D_f)/2, d = (D₀ − D_f)/2, t = l/(fN),
 *             MRR = πD_avg d f N, Torque = F_c D_avg/2, Power = Torque·ω
 *   passes    n_r = ⌈(d_total − n_f d_f)/d_r⌉ roughing and n_f finishing passes, one N per group from its mean diameter
 *   taper     same kinematics; removed volume = cylinder − frustum
 *   grooving  radial plunge of a tool of width w: t = d/(fN), MRR_avg = π D_avg w f N (cut-off: d = D/2)
 *   threading feed per rev = pitch p, t = n_passes·l/(pN), ISO thread depth h = 0.6134p
 *   drilling  MRR = (πD²/4) f N, t = (l + A)/(fN), A = ½D tan(90° − θ/2) or the starting height above the surface
 *   milling   V = πDN, v = f N n, MRR = w d v, t = (l + l_c)/v, l_c = √(Dd) (Kalpakjian) or √(d(D − d)) (exact),
 *             t_c = 2f√(d/D), Torque = F_c D/2; face milling l_c = D/2 on both ends; end milling at the side of the part
 *             l_c = √(Dw − w²) on both ends, D/2 for w ≥ D/2
 *   power     P = u_t·MRR (specific energy) or P = F_c·V_avg (given cutting force)
 *   Merchant  φ = 45° + α/2 − β/2, r_c = sin φ / cos(φ − α), F_t = F_c tan(β − α);  Taylor V Tⁿ = C
 */

export * from './model';

const modeIs = (v: Values, ...m: MachMode[]) => (m as string[]).includes(str(v, 'mode'));
const rotary = (v: Values) => !modeIs(v, 'broaching');
const speeds = (v: Values) => !modeIs(v, 'broaching', 'economics');
const givenV = (v: Values) => str(v, 'speedBasis') === 'V';
const milling = (v: Values) => isMilling(str(v, 'mode') as MachMode);
/** Tool life by Taylor: not for a broach, which cuts so slowly that the formula gives years. */
const taylor = (v: Values) => !modeIs(v, 'broaching');
const tests = (v: Values) => taylor(v) && str(v, 'taylorFrom') === 'tests';
/** Economics only needs the time of the cut, no force. */
const cuts = (v: Values) => !modeIs(v, 'economics');
const materialProps = (v: Values): MaterialPropKey[] => (cuts(v) && str(v, 'powerBasis') !== 'Fc' ? ['ut'] : []);

const inputs: InputField[] = [
  {
    key: 'mode',
    label: 'Machining operation',
    group: 'Operation',
    kind: 'select',
    default: 'turning',
    options: [
      { value: 'turning', label: 'Turning (straight turning on a lathe)' },
      { value: 'passes', label: 'Turning in roughing and finishing passes' },
      { value: 'taper', label: 'Taper turning' },
      { value: 'facing', label: 'Facing (radial feed across the end face)' },
      { value: 'grooving', label: 'Grooving / cutting off (radial plunge)' },
      { value: 'threading', label: 'Threading (single-point thread cutting)' },
      { value: 'boring', label: 'Boring (enlarging a hole)' },
      { value: 'drilling', label: 'Drilling (twist drill)' },
      { value: 'milling', label: 'Peripheral (slab) milling — conventional or climb' },
      { value: 'end_milling', label: 'End milling (side cut)' },
      { value: 'face_milling', label: 'Face milling' },
      { value: 'broaching', label: 'Broaching (linear multi-tooth cut)' },
      { value: 'economics', label: 'Cutting economics & surface finish (V_opt cost/prod, R_a/R_t)' },
    ],
  },
  {
    key: 'D',
    label: 'Diameter (work / bore / drill / cutter)',
    symbol: 'D',
    unit: 'mm',
    group: 'Cutting Conditions',
    kind: 'number',
    min: 0.1,
    max: 5000,
    default: 60,
    help: 'Turning, facing, grooving, threading: workpiece D₀ · taper: large end · boring: initial bore · drilling: drill · milling: cutter.',
    showIf: rotary,
  },
  { key: 'DfPass', label: 'Final diameter', symbol: 'D_f', unit: 'mm', group: 'Cutting Conditions', kind: 'number', min: 0.1, max: 5000, default: 44, showIf: (v) => modeIs(v, 'passes') },
  { key: 'Dsmall', label: 'Small-end diameter of the taper', symbol: 'D_1', unit: 'mm', group: 'Cutting Conditions', kind: 'number', min: 0.1, max: 5000, default: 50, showIf: (v) => modeIs(v, 'taper') },
  { key: 'Lcut', label: 'Length of cut / hole depth', symbol: 'l', unit: 'mm', group: 'Cutting Conditions', kind: 'number', min: 0.1, max: 100000, default: 180, showIf: (v) => !modeIs(v, 'facing', 'grooving') },
  {
    key: 'speedBasis',
    label: 'Speed given as',
    group: 'Cutting Conditions',
    kind: 'select',
    default: 'N',
    options: [
      { value: 'N', label: 'Spindle speed N (rpm)' },
      { value: 'V', label: 'Cutting speed V (m/min): N = V/(πD)' },
    ],
    showIf: speeds,
  },
  { key: 'N', label: 'Spindle speed', symbol: 'N', unit: 'rpm', group: 'Cutting Conditions', kind: 'number', min: 0.1, max: 100000, default: 800, showIf: (v) => speeds(v) && !modeIs(v, 'passes') && !givenV(v) },
  {
    key: 'Vin',
    label: 'Cutting speed',
    symbol: 'V',
    unit: 'm/min',
    group: 'Cutting Conditions',
    kind: 'number',
    min: 0.1,
    max: 10000,
    default: 120,
    help: 'Turning, taper, boring: at the mean diameter, V = π·D_avg·N. 1 m/s = 60 m/min.',
    showIf: (v) => speeds(v) && !modeIs(v, 'passes') && givenV(v),
  },
  { key: 'Vbroach', label: 'Broaching speed', symbol: 'V', unit: 'm/min', group: 'Cutting Conditions', kind: 'number', min: 0.1, max: 200, default: 8, showIf: (v) => modeIs(v, 'broaching') },
  {
    key: 'feedBasis',
    label: 'Feed given as',
    group: 'Cutting Conditions',
    kind: 'select',
    default: 'tooth',
    options: [
      { value: 'tooth', label: 'Feed per tooth f (mm/tooth)' },
      { value: 'table', label: 'Feed speed of the table v (mm/min)' },
    ],
    showIf: milling,
  },
  { key: 'vTable', label: 'Feed speed of the table', symbol: 'v', unit: 'mm/min', group: 'Cutting Conditions', kind: 'number', min: 0.01, max: 100000, default: 300, help: 'The feed per tooth follows: f = v/(N·n). 1 mm/s = 60 mm/min.', showIf: (v) => milling(v) && str(v, 'feedBasis') === 'table' },
  {
    key: 'f',
    label: 'Feed (mm/rev · mm/tooth for milling · rise per tooth for broaching)',
    symbol: 'f',
    unit: 'mm',
    group: 'Cutting Conditions',
    kind: 'number',
    min: 0.0001,
    max: 20,
    default: 0.25,
    help: 'Grooving: radial feed per revolution.',
    showIf: (v) => !modeIs(v, 'threading', 'passes') && !(milling(v) && str(v, 'feedBasis') === 'table'),
  },
  {
    key: 'd',
    label: 'Depth of cut (grooving: groove depth, D/2 = cut off · broaching: total depth)',
    symbol: 'd',
    unit: 'mm',
    group: 'Cutting Conditions',
    kind: 'number',
    min: 0.001,
    max: 200,
    default: 2.5,
    help: 'Turning: d = (D₀ − D_f)/2 · end milling: axial depth.',
    showIf: (v) => !modeIs(v, 'drilling', 'threading', 'taper', 'passes'),
  },
  { key: 'wMill', label: 'Width of cut (grooving: tool width · end milling: radial depth)', symbol: 'w', unit: 'mm', group: 'Cutting Conditions', kind: 'number', min: 0.1, max: 5000, default: 40, showIf: (v) => milling(v) || modeIs(v, 'broaching', 'grooving') },
  { key: 'zTeeth', label: 'Number of cutter teeth', symbol: 'n', group: 'Cutting Conditions', kind: 'number', min: 1, max: 200, step: 1, default: 6, showIf: milling },
  {
    key: 'millDir',
    label: 'Milling direction',
    group: 'Cutting Conditions',
    kind: 'select',
    default: 'conventional',
    options: [
      { value: 'conventional', label: 'Conventional (up) milling' },
      { value: 'climb', label: 'Climb (down) milling' },
    ],
    showIf: (v) => modeIs(v, 'milling', 'end_milling'),
  },
  {
    key: 'lcRule',
    label: 'Cutter approach l_c',
    group: 'Cutting Conditions',
    kind: 'select',
    default: 'kalpakjian',
    options: [
      { value: 'kalpakjian', label: 'l_c = √(D·d) (Kalpakjian)' },
      { value: 'exact', label: 'l_c = √(d(D − d)) (exact geometry, Groover)' },
    ],
    showIf: (v) => modeIs(v, 'milling'),
  },
  { key: 'point', label: 'Drill point angle', symbol: '\\theta', unit: '°', group: 'Cutting Conditions', kind: 'number', min: 60, max: 180, default: 118, showIf: (v) => modeIs(v, 'drilling') },
  {
    key: 'drillPath',
    label: 'Extra travel of the drill',
    group: 'Cutting Conditions',
    kind: 'select',
    default: 'point',
    options: [
      { value: 'point', label: 'Drill point: A = ½D·tan(90° − θ/2)' },
      { value: 'clearance', label: 'Starting height above the surface' },
      { value: 'both', label: 'Starting height and drill point' },
    ],
    showIf: (v) => modeIs(v, 'drilling'),
  },
  { key: 'hClear', label: 'Starting height of the drill above the surface', symbol: 'h', unit: 'mm', group: 'Cutting Conditions', kind: 'number', min: 0, max: 1000, default: 12.5, showIf: (v) => modeIs(v, 'drilling') && str(v, 'drillPath') !== 'point' },
  { key: 'nHoles', label: 'Number of holes', symbol: 'n_h', group: 'Cutting Conditions', kind: 'number', min: 1, max: 1000, step: 1, default: 1, showIf: (v) => modeIs(v, 'drilling') },
  { key: 'fRapid', label: 'Feed of retraction and moves (0 = not given)', symbol: 'f_{\\text{rapid}}', unit: 'mm/rev', group: 'Cutting Conditions', kind: 'number', min: 0, max: 1000, default: 0, help: 'Adds the way back out of every hole and the moves between the holes to the total time.', showIf: (v) => modeIs(v, 'drilling') },
  { key: 'moveLen', label: 'Total way between the holes (0 = not given)', symbol: 's', unit: 'mm', group: 'Cutting Conditions', kind: 'number', min: 0, max: 100000, default: 0, help: 'Holes on a bolt circle: π·D_bc.', showIf: (v) => modeIs(v, 'drilling') && num(v, 'fRapid') > 0 },
  { key: 'dRough', label: 'Largest depth of cut, roughing', symbol: 'd_r', unit: 'mm', group: 'Roughing Passes', kind: 'number', min: 0.001, max: 200, default: 2, showIf: (v) => modeIs(v, 'passes') },
  { key: 'fRough', label: 'Feed, roughing', symbol: 'f_r', unit: 'mm/rev', group: 'Roughing Passes', kind: 'number', min: 0.0001, max: 20, default: 0.3, showIf: (v) => modeIs(v, 'passes') },
  { key: 'NRough', label: 'Spindle speed, roughing', symbol: 'N_r', unit: 'rpm', group: 'Roughing Passes', kind: 'number', min: 0.1, max: 100000, default: 600, showIf: (v) => modeIs(v, 'passes') && !givenV(v) },
  { key: 'VRough', label: 'Cutting speed, roughing', symbol: 'V_r', unit: 'm/min', group: 'Roughing Passes', kind: 'number', min: 0.1, max: 10000, default: 100, help: 'At the mean diameter of all roughing passes.', showIf: (v) => modeIs(v, 'passes') && givenV(v) },
  { key: 'nFin', label: 'Number of finishing passes', symbol: 'n_f', group: 'Finishing Passes', kind: 'number', min: 0, max: 50, step: 1, default: 1, help: '0 = roughing only. The finishing stock is set aside first, the rest is roughed.', showIf: (v) => modeIs(v, 'passes') },
  { key: 'dFin', label: 'Depth of cut, finishing', symbol: 'd_f', unit: 'mm', group: 'Finishing Passes', kind: 'number', min: 0.001, max: 200, default: 0.5, showIf: (v) => modeIs(v, 'passes') },
  { key: 'fFin', label: 'Feed, finishing', symbol: 'f_f', unit: 'mm/rev', group: 'Finishing Passes', kind: 'number', min: 0.0001, max: 20, default: 0.1, showIf: (v) => modeIs(v, 'passes') },
  { key: 'NFin', label: 'Spindle speed, finishing', symbol: 'N_f', unit: 'rpm', group: 'Finishing Passes', kind: 'number', min: 0.1, max: 100000, default: 1000, showIf: (v) => modeIs(v, 'passes') && !givenV(v) },
  { key: 'VFin', label: 'Cutting speed, finishing', symbol: 'V_f', unit: 'm/min', group: 'Finishing Passes', kind: 'number', min: 0.1, max: 10000, default: 150, showIf: (v) => modeIs(v, 'passes') && givenV(v) },
  { key: 'pitch', label: 'Tooth pitch of the broach', symbol: 'p', unit: 'mm', group: 'Cutting Conditions', kind: 'number', min: 0.5, max: 200, default: 12, showIf: (v) => modeIs(v, 'broaching') },
  { key: 'threadPitch', label: 'Thread pitch (= feed per revolution)', symbol: 'p', unit: 'mm', group: 'Cutting Conditions', kind: 'number', min: 0.1, max: 20, default: 2, showIf: (v) => modeIs(v, 'threading') },
  { key: 'passes', label: 'Number of threading passes', symbol: 'n_p', group: 'Cutting Conditions', kind: 'number', min: 1, max: 50, step: 1, default: 6, showIf: (v) => modeIs(v, 'threading') },
  {
    key: 'powerBasis',
    label: 'Cutting power from',
    group: 'Power',
    kind: 'select',
    default: 'ut',
    help: 'Problems often give U in J/cm³: 1000 J/cm³ = 1 W·s/mm³.',
    showIf: cuts,
    options: [
      { value: 'ut', label: 'Specific energy: P = u_t · MRR (material)' },
      { value: 'Fc', label: 'Given cutting force: P = F_c · V_avg' },
    ],
  },
  { key: 'FcGiven', label: 'Cutting force', symbol: 'F_c', unit: 'N', group: 'Power', kind: 'number', min: 0.01, max: 1e7, default: 1000, help: 'Torque = F_c·D_avg/2 and Power = Torque·ω.', showIf: (v) => cuts(v) && str(v, 'powerBasis') === 'Fc' },
  { key: 'eta', label: 'Machine efficiency', symbol: '\\eta', unit: '%', group: 'Power', kind: 'number', min: 1, max: 100, default: 90, help: 'Motor (gross) power = cutting power / η.', showIf: cuts },
  { key: 'rake', label: 'Tool rake angle', symbol: '\\alpha', unit: '°', group: 'Chip Formation & Tool Life', kind: 'number', min: -30, max: 40, default: 10, showIf: cuts },
  { key: 'muTool', label: 'Tool–chip friction coefficient', symbol: '\\mu', group: 'Chip Formation & Tool Life', kind: 'number', min: 0.01, max: 2, default: 0.5, showIf: cuts },
  {
    key: 'taylorFrom',
    label: 'Taylor constants',
    group: 'Chip Formation & Tool Life',
    kind: 'select',
    default: 'given',
    options: [
      { value: 'given', label: 'C and n given' },
      { value: 'tests', label: 'From two tool-life tests (V₁, T₁), (V₂, T₂)' },
    ],
    showIf: taylor,
  },
  { key: 'VT1', label: 'Test 1: cutting speed', symbol: 'V_1', unit: 'm/min', group: 'Chip Formation & Tool Life', kind: 'number', min: 0.1, max: 10000, default: 150, showIf: tests },
  { key: 'TT1', label: 'Test 1: tool life', symbol: 'T_1', unit: 'min', group: 'Chip Formation & Tool Life', kind: 'number', min: 0.01, max: 100000, default: 40, showIf: tests },
  { key: 'VT2', label: 'Test 2: cutting speed', symbol: 'V_2', unit: 'm/min', group: 'Chip Formation & Tool Life', kind: 'number', min: 0.1, max: 10000, default: 200, showIf: tests },
  { key: 'TT2', label: 'Test 2: tool life', symbol: 'T_2', unit: 'min', group: 'Chip Formation & Tool Life', kind: 'number', min: 0.01, max: 100000, default: 10, showIf: tests },
  { key: 'C_taylor', label: 'Taylor constant (V at T = 1 min)', symbol: 'C', unit: 'm/min', group: 'Chip Formation & Tool Life', kind: 'number', min: 1, max: 5000, default: 300, showIf: (v) => taylor(v) && !tests(v) },
  {
    key: 'n_taylor',
    label: 'Taylor exponent',
    symbol: 'n',
    group: 'Chip Formation & Tool Life',
    kind: 'number',
    min: 0.01,
    max: 1,
    default: 0.25,
    help: 'HSS 0.08–0.2 · cast alloys 0.1–0.15 · carbides 0.2–0.5 · ceramics 0.5–0.7.',
    showIf: (v) => taylor(v) && !tests(v),
  },
  { key: 'TWant', label: 'Find V for this tool life (0 = not given)', symbol: 'T', unit: 'min', group: 'Chip Formation & Tool Life', kind: 'number', min: 0, max: 100000, default: 0, showIf: (v) => cuts(v) && taylor(v) },
  { key: 'rNose', label: 'Tool nose radius (for R_a / R_t)', symbol: 'R', unit: 'mm', group: 'Economics & Surface Finish', kind: 'number', min: 0.05, max: 5, default: 0.8, showIf: (v) => modeIs(v, 'economics') },
  { key: 'tLoad', label: 'Handling / setup time per part', symbol: 't_l', unit: 'min', group: 'Economics & Surface Finish', kind: 'number', min: 0, max: 60, default: 1.5, showIf: (v) => modeIs(v, 'economics') },
  { key: 'tChange', label: 'Tool change time per edge', symbol: 't_c', unit: 'min', group: 'Economics & Surface Finish', kind: 'number', min: 0.1, max: 30, default: 2.0, showIf: (v) => modeIs(v, 'economics') },
  { key: 'CoRate', label: 'Machine + operator rate', symbol: 'C_o', unit: '$/min', group: 'Economics & Surface Finish', kind: 'number', min: 0.05, max: 50, default: 1.5, showIf: (v) => modeIs(v, 'economics') },
  { key: 'CtEdge', label: 'Tool cost per cutting edge', symbol: 'C_t', unit: '$', group: 'Economics & Surface Finish', kind: 'number', min: 0, max: 500, default: 6.0, showIf: (v) => modeIs(v, 'economics') },
];

const passName = { rough: 'roughing', finish: 'finishing' } as const;
const passSym = { rough: 'r', finish: 'f' } as const;

/** Diameters Ø66 → 63 → … of a pass plan; long plans are shortened in the middle. */
function diameters(plan: PassPlan): string {
  const all = [plan.passes[0].D0, ...plan.passes.map((q) => q.D1)].map((x) => texNum(x));
  const shown = all.length > 13 ? [...all.slice(0, 5), '\\cdots', ...all.slice(-5)] : all;
  return `\\varnothing\\; ${shown.join(' \\to ')}`;
}

function passSteps(p: MachParams, plan: PassPlan): Step[] {
  const { groups, passes } = plan;
  const rough = groups.find((g) => g.kind === 'rough');
  const fin = groups.find((g) => g.kind === 'finish');
  const first = passes[0];
  const last = passes[passes.length - 1];
  const total = (first.D0 - last.D1) / 2;
  const stock = fin ? (fin.D0 - fin.D1) / 2 : 0;
  const dr = rough ? Math.max(...passes.filter((q) => q.kind === 'rough').map((q) => q.d)) : 0;
  const mrr = (q: typeof first) => `\\pi\\times\\frac{${texNum(q.D0)} + ${texNum(q.D1)}}{2}\\times ${texNum(q.d)}\\times ${texNum(q.f)}\\times ${texNum(q.N)} = ${texQ(q.MRR, 'mm^3/min')}`;
  return [
    {
      title: '1. Number of passes',
      tex:
        `d_{\\text{total}} = \\frac{D_0 - D_f}{2} = \\frac{${texNum(first.D0)} - ${texNum(last.D1)}}{2} = ${texQ(total, 'mm')}` +
        (fin ? `, \\qquad n_f d_f = ${fin.n}\\times ${texNum(stock / fin.n)} = ${texQ(stock, 'mm')}` : '') +
        (rough ? `\\\\n_r = \\left\\lceil\\frac{${fin ? `${texNum(total)} - ${texNum(stock)}` : texNum(total)}}{d_r}\\right\\rceil = \\left\\lceil\\frac{${texNum(total - stock)}}{${texNum(p.dRough)}}\\right\\rceil = ${rough.n}` : '') +
        `\\\\${diameters(plan)}\\;\\text{mm}`,
      note: rough && rough.n * p.dRough > total - stock + 1e-9 ? `The last roughing pass only takes the rest (at most ${fmt(dr, 4)} mm per pass).` : 'The depth is measured on the radius: half of the diameter difference.',
    },
    {
      title: '2. Spindle speed and feed speed',
      tex: groups
        .map((g) => {
          const i = passSym[g.kind];
          const D = `D_{\\text{avg}} = \\frac{${texNum(g.D0)} + ${texNum(g.D1)}}{2} = ${texQ(g.Davg, 'mm')}`;
          const N = p.fromV ? `N_${i} = \\frac{V_${i}}{\\pi D_{\\text{avg}}} = \\frac{${texNum(g.V)}\\times 1000}{\\pi\\times ${texNum(g.Davg)}} = ${texQ(g.N, 'rpm')}` : `V_${i} = \\pi D_{\\text{avg}} N_${i} = ${texQ(g.V, 'm/min')}`;
          return `\\text{${passName[g.kind]}: } ${D}, \\qquad ${N}\\\\v_${i} = f_${i} N_${i} = ${texNum(g.f)}\\times ${texNum(g.N)} = ${texQ(g.v, 'mm/min')}`;
        })
        .join('\\\\'),
      note: 'One spindle speed per group of passes, from the mean diameter of the group.',
    },
    {
      title: '3. Material removal rate, first and last pass',
      tex: `\\text{MRR} = \\pi D_{\\text{avg}}\\, d f N\\\\\\text{first: } ${mrr(first)}${passes.length > 1 ? `\\\\\\text{last: } ${mrr(last)}` : ''}`,
      note: 'Here D_avg is the mean diameter of that one pass.',
    },
    {
      title: '4. Cutting time',
      tex:
        groups.map((g) => `t_${passSym[g.kind]} = \\frac{l}{v_${passSym[g.kind]}} = \\frac{${texNum(p.Lcut)}}{${texNum(g.v)}} = ${texQ(g.t, 'min')}`).join(', \\qquad ') +
        `\\\\t_{\\text{total}} = ${groups.map((g) => `${g.n}\\times ${texNum(g.t)}`).join(' + ')} = ${texQ(plan.t, 'min')}`,
    },
  ];
}

function passOutputs(plan: PassPlan): OutputValue[] {
  const g = (kind: 'rough' | 'finish') => plan.groups.find((x) => x.kind === kind);
  const rough = g('rough');
  const fin = g('finish');
  const last = plan.passes[plan.passes.length - 1];
  const side = (x: typeof rough, primary: boolean): OutputValue[] =>
    x
      ? [
          { key: x.kind === 'rough' ? 'nR' : 'nF', label: `Number of ${passName[x.kind]} passes`, symbol: `n_${passSym[x.kind]}`, value: x.n, digits: 3, primary },
          { key: x.kind === 'rough' ? 'NR' : 'NF', label: `Spindle speed, ${passName[x.kind]}`, symbol: `N_${passSym[x.kind]}`, value: x.N, unit: 'rpm', primary },
        ]
      : [];
  const detail = (x: typeof rough): OutputValue[] =>
    x
      ? [
          { key: x.kind === 'rough' ? 'VR' : 'VF', label: `Cutting speed, ${passName[x.kind]} (at D_avg)`, symbol: `V_${passSym[x.kind]}`, value: x.V, unit: 'm/min' },
          { key: x.kind === 'rough' ? 'vR' : 'vF', label: `Feed speed, ${passName[x.kind]}`, symbol: `v_${passSym[x.kind]}`, value: x.v, unit: 'mm/min' },
          { key: x.kind === 'rough' ? 'tR' : 'tF', label: `Time of one ${passName[x.kind]} pass`, symbol: `t_${passSym[x.kind]}`, value: x.t, unit: 'min' },
        ]
      : [];
  return [
    { key: 'tTot', label: 'Total cutting time', symbol: 't_{\\text{total}}', value: plan.t, unit: 'min', primary: true },
    ...side(rough, true),
    ...side(fin, true),
    ...detail(rough),
    ...detail(fin),
    ...(plan.passes.length > 1 ? [{ key: 'MRRlast', label: 'Material removal rate, last pass', symbol: '\\text{MRR}_{\\text{last}}', value: last.MRR / 1000, unit: 'cm³/min' }] : []),
  ];
}

function compute(v: Values, m: Material): ComputeResult {
  const p = readMach(v, m);
  const fail = (message: string): ComputeResult => ({ ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message }] });
  if ((p.mode === 'turning' || p.mode === 'facing') && !(p.d < p.D / 2)) return fail('Depth of cut d must be smaller than the workpiece radius D/2.');
  if (p.mode === 'grooving' && !(p.d <= p.D / 2 + 1e-9)) return fail('The groove depth cannot exceed the workpiece radius D/2 (d = D/2 cuts the part off).');
  if (p.mode === 'taper' && !(p.Dsmall > 0 && p.Dsmall < p.D)) return fail('The small-end diameter D₁ must be positive and smaller than the large-end diameter D₀.');
  if (p.mode === 'threading' && !(0.6134 * p.threadPitch < p.D / 2)) return fail('The thread depth 0.6134·p must be smaller than the workpiece radius.');
  if (p.mode === 'milling' && !(p.d < p.D)) return fail('Depth of cut must be smaller than the cutter diameter.');
  if (p.mode === 'face_milling' && !(p.wMill <= p.D)) return fail('For one face-milling pass the width of cut w must not exceed the cutter diameter D.');
  if (p.mode === 'end_milling' && !(p.wMill <= p.D)) return fail('The radial depth of cut w must not exceed the diameter D of the end mill.');
  if (typeof p.plan === 'string') return fail(p.plan);
  if (tests(v) && !(p.n_taylor >= 0.01 && p.n_taylor <= 2)) return fail('The two tool-life tests do not give a Taylor exponent: the tool must last longer at the lower cutting speed.');
  if (p.mode === 'broaching' && !(p.d >= p.f)) return fail('Total broaching depth must be at least one rise per tooth.');
  if (p.powerFromFc && !(p.FcGiven > 0)) return fail('Enter a positive cutting force F_c.');
  const sol = solveMachining(p);
  const Pscaled = scalePower(sol.Pc);
  const Pg = scalePower(sol.Pgross);
  const Fscaled = scaleForce(sol.Fc);
  const steps: Step[] = [];
  const warnings: Warning[] = [];
  const cutOff = p.mode === 'grooving' && p.d >= p.D / 2 - 1e-9;
  const life = taylor(v);
  const want = life ? num(v, 'TWant') || 0 : 0;
  /** Step number: the pass plan takes the first four. */
  const k = (i: number) => (p.mode === 'passes' ? i + 3 : i);

  if (p.mode === 'economics') {
    if (!(p.n_taylor > 0 && p.n_taylor < 1)) return fail('Taylor exponent n must lie strictly between 0 and 1 for a finite optimum speed.');
    const tl = num(v, 'tLoad');
    const tc = num(v, 'tChange');
    const Co = num(v, 'CoRate');
    const Ct = num(v, 'CtEdge');
    const Rnose = num(v, 'rNose');
    const ToptCost = (1 / p.n_taylor - 1) * (tc + Ct / Co);
    const VoptCost = p.C_taylor / Math.pow(ToptCost, p.n_taylor);
    const ToptProd = (1 / p.n_taylor - 1) * tc;
    const VoptProd = p.C_taylor / Math.pow(ToptProd, p.n_taylor);
    const tmAt = (V: number) => (Math.PI * p.D * p.Lcut) / (1000 * p.f * V);
    const lifeAt = (V: number) => Math.pow(p.C_taylor / V, 1 / p.n_taylor);
    const costAt = (V: number) => {
      const tm = tmAt(V);
      const T = lifeAt(V);
      return Co * tl + Co * tm + (Co * tc + Ct) * (tm / T);
    };
    const timeAt = (V: number) => {
      const tm = tmAt(V);
      const T = lifeAt(V);
      return tl + tm + tc * (tm / T);
    };
    const CpMin = costAt(VoptCost);
    const TpMin = timeAt(VoptProd);
    const RtUm = ((p.f * p.f) / (8 * Rnose)) * 1000;
    const RaUm = ((p.f * p.f) / (32 * Rnose)) * 1000;
    const stepsEc: Step[] = [
      {
        title: '1. Optimum tool life & speed for minimum cost',
        tex:
          `T_{\\text{opt,cost}} = \\left(\\frac{1}{n} - 1\\right)\\left(t_c + \\frac{C_t}{C_o}\\right) = \\left(\\frac{1}{${texNum(p.n_taylor)}} - 1\\right)\\left(${texNum(tc)} + \\frac{${texNum(Ct)}}{${texNum(Co)}}\\right) = ${texQ(ToptCost, 'min')}\\\\` +
          `V_{\\text{opt,cost}} = \\frac{C}{T_{\\text{opt,cost}}^n} = \\frac{${texNum(p.C_taylor)}}{${texNum(ToptCost)}^{${texNum(p.n_taylor)}}} = ${texQ(VoptCost, 'm/min')}, \\qquad C_{p,\\min} = ${texNum(CpMin)}\\;\\text{USD/part}`,
      },
      {
        title: '2. Optimum speed for maximum production rate (High-Efficiency Range)',
        tex:
          `T_{\\text{opt,prod}} = \\left(\\frac{1}{n} - 1\\right) t_c = ${texQ(ToptProd, 'min')}, \\qquad V_{\\text{opt,prod}} = \\frac{C}{T_{\\text{opt,prod}}^n} = ${texQ(VoptProd, 'm/min')}, \\qquad T_{p,\\min} = ${texQ(TpMin, 'min/part')}`,
        note: `High-efficiency machining range: ${fmt(VoptCost, 3)} ≤ V ≤ ${fmt(VoptProd, 3)} m/min.`,
      },
      {
        title: '3. Ideal turning surface roughness (cusp geometry)',
        tex:
          `R_t = \\frac{f^2}{8R} = \\frac{${texNum(p.f)}^2}{8\\times ${texNum(Rnose)}} = ${texQ(RtUm, '\\mu m')}, \\qquad R_a \\approx \\frac{f^2}{32 R} = ${texQ(RaUm, '\\mu m')}`,
      },
    ];
    return {
      ok: true,
      outputs: [
        { key: 'Vcost', label: 'Min-cost cutting speed', symbol: 'V_{\\text{opt,cost}}', value: VoptCost, unit: 'm/min', primary: true },
        { key: 'Vprod', label: 'Max-production speed', symbol: 'V_{\\text{opt,prod}}', value: VoptProd, unit: 'm/min', primary: true },
        { key: 'CpMin', label: 'Minimum cost per piece', symbol: 'C_{p,\\min}', value: CpMin, unit: '$/part', primary: true },
        { key: 'TpMin', label: 'Minimum time per piece', symbol: 'T_{p,\\min}', value: TpMin, unit: 'min/part' },
        { key: 'Tcost', label: 'Optimal tool life (cost)', symbol: 'T_{\\text{opt,cost}}', value: ToptCost, unit: 'min' },
        { key: 'Rt', label: 'Peak-to-valley roughness R_t', symbol: 'R_t', value: RtUm, unit: 'μm' },
        { key: 'Ra', label: 'Arithmetic roughness R_a', symbol: 'R_a', value: RaUm, unit: 'μm', primary: true },
      ],
      steps: stepsEc,
      warnings: [{ level: 'info', message: `High-efficiency range: ${fmt(VoptCost, 3)} to ${fmt(VoptProd, 3)} m/min.` }],
    };
  }

  const avg = usesDavg(p.mode);
  // the cutting speed may be the given value
  const nLine = p.fromV ? `N = \\frac{V}{\\pi ${avg ? 'D_{\\text{avg}}' : 'D'}} = \\frac{${texNum(num(v, 'Vin'))}\\times 1000}{\\pi\\times ${texNum(speedDiameter(p))}} = ${texQ(p.N, 'rpm')}\\\\` : '';
  const fLine = isMilling(p.mode) && str(v, 'feedBasis') === 'table' ? `f = \\frac{v}{N n} = \\frac{${texNum(num(v, 'vTable'))}}{${texNum(p.N)}\\times ${texNum(p.zTeeth)}} = ${texQ(p.f, 'mm/tooth')}\\\\` : '';
  const kin: Record<Exclude<MachMode, 'economics' | 'passes'>, string> = {
    turning:
      `D_f = D_0 - 2d = ${texQ(p.D - 2 * p.d, 'mm')}, \\qquad D_{\\text{avg}} = \\frac{D_0 + D_f}{2} = ${texQ(sol.Davg, 'mm')}\\\\` +
      nLine +
      `V = \\pi D_{\\text{avg}} N = \\pi\\times ${texNum(sol.Davg / 1000)}\\times ${texNum(p.N)} = ${texQ(sol.V_tool, 'm/min')}, \\qquad V_{\\max} = \\pi D_0 N = ${texQ(sol.V_mmin, 'm/min')}\\\\` +
      `\\text{MRR} = \\pi D_{\\text{avg}} d f N = \\pi\\times ${texNum(sol.Davg)}\\times ${texNum(p.d)}\\times ${texNum(p.f)}\\times ${texNum(p.N)} = ${texQ(sol.MRR_mm3min, 'mm^3/min')}\\\\` +
      `v_f = f N = ${texQ(sol.feedRate_mmmin, 'mm/min')}, \\qquad t = \\frac{l}{f N} = \\frac{${texNum(p.Lcut)}}{${texNum(p.f)}\\times ${texNum(p.N)}} = ${texQ(sol.tm_s / 60, 'min')}`,
    taper:
      `\\tan\\theta = \\frac{D_0 - D_1}{2l} \\implies \\theta = ${texQ(sol.taperDeg, '^\\circ')}, \\qquad D_{\\text{avg}} = D_0 - \\frac{D_0 - D_1}{4} = ${texQ(sol.Davg, 'mm')}\\\\` +
      nLine +
      `V = \\pi D_{\\text{avg}} N = ${texQ(sol.V_tool, 'm/min')}, \\qquad V_{\\max} = \\pi D_0 N = ${texQ(sol.V_mmin, 'm/min')}\\\\` +
      `V_{\\text{removed}} = \\frac{\\pi l D_0^2}{4} - \\frac{\\pi l}{12}\\left(D_0^2 + D_0 D_1 + D_1^2\\right) = ${texQ(sol.volume, 'mm^3')}\\\\` +
      `t = \\frac{l}{f N} = ${texQ(sol.tm_s / 60, 'min')}, \\qquad \\text{MRR}_{\\text{avg}} = \\frac{V_{\\text{removed}}}{t} = ${texQ(sol.MRR_mm3min, 'mm^3/min')}`,
    boring:
      `D_{\\text{avg}} = D + d = ${texQ(sol.Davg, 'mm')}\\\\` +
      nLine +
      `V = \\pi D_{\\text{avg}} N = ${texQ(sol.V_tool, 'm/min')}, \\qquad V_{\\max} = \\pi (D + 2d) N = ${texQ(sol.V_mmin, 'm/min')}\\\\` +
      `\\text{MRR} = \\pi D_{\\text{avg}} d f N = ${texQ(sol.MRR_mm3min, 'mm^3/min')}, \\qquad t = \\frac{l}{f N} = ${texQ(sol.tm_s / 60, 'min')}`,
    facing:
      nLine +
      `V_{\\max} = \\pi D N = ${texQ(sol.V_mmin, 'm/min')} \\;(\\to 0 \\text{ at the centre}), \\qquad t = \\frac{D/2}{f N} = ${texQ(sol.tm_s / 60, 'min')}\\\\` +
      `\\text{MRR}_{\\text{avg}} = \\frac{\\pi D^2 d/4}{t} = \\frac{\\pi D d f N}{2} = ${texQ(sol.MRR_mm3min, 'mm^3/min')}`,
    grooving:
      nLine +
      `V_{\\max} = \\pi D N = ${texQ(sol.V_mmin, 'm/min')}, \\qquad D_{\\text{avg}} = D - d = ${texQ(sol.Davg, 'mm')}\\\\` +
      `t = \\frac{d}{f N} = \\frac{${texNum(p.d)}}{${texNum(p.f)}\\times ${texNum(p.N)}} = ${texQ(sol.tm_s / 60, 'min')}, \\qquad V_{\\text{removed}} = \\pi w d (D - d) = ${texQ(sol.volume, 'mm^3')}\\\\` +
      `\\text{MRR}_{\\text{avg}} = \\pi D_{\\text{avg}}\\,w f N = ${texQ(sol.MRR_mm3min, 'mm^3/min')}, \\qquad \\text{MRR}_{\\max} = \\pi D w f N = ${texQ(Math.PI * p.D * p.wMill * p.f * p.N, 'mm^3/min')}`,
    threading:
      nLine +
      `f = p = ${texQ(p.threadPitch, 'mm/rev')}, \\qquad v = pN = ${texQ(sol.feedRate_mmmin, 'mm/min')}, \\qquad V = \\pi D N = ${texQ(sol.V_mmin, 'm/min')}\\\\` +
      `h = 0.6134\\,p = ${texQ(sol.threadDepth, 'mm')} \\;(\\text{ISO metric}), \\qquad \\text{depth per pass} = \\frac{h}{n_p} = ${texQ(sol.threadDepth / p.passes, 'mm')}\\\\` +
      `t = \\frac{n_p\\,l}{pN} = \\frac{${texNum(p.passes)}\\times ${texNum(p.Lcut)}}{${texNum(p.threadPitch)}\\times ${texNum(p.N)}} = ${texQ(sol.tm_s / 60, 'min')}, \\qquad \\text{MRR}_{\\text{avg}} = \\frac{\\pi D_{\\text{avg}}(h/2)\\,l}{t} = ${texQ(sol.MRR_mm3min, 'mm^3/min')}`,
    drilling:
      nLine +
      `V = \\pi D N = ${texQ(sol.V_mmin, 'm/min')}, \\qquad v_f = f N = ${texQ(sol.feedRate_mmmin, 'mm/min')}, \\qquad \\text{MRR} = \\frac{\\pi D^2}{4} f N = ${texQ(sol.MRR_mm3min, 'mm^3/min')}\\\\` +
      (p.drillPath === 'clearance' ? '' : `A = \\tfrac{1}{2} D \\tan\\left(90^\\circ - \\frac{\\theta}{2}\\right) = ${texQ(sol.pointA, 'mm')}, \\qquad `) +
      `t = \\frac{l${p.drillPath === 'clearance' ? '' : ' + A'}${p.drillPath === 'point' ? '' : ' + h'}}{f N} = \\frac{${texNum(p.Lcut + sol.approach)}}{${texNum(sol.feedRate_mmmin)}} = ${texQ(sol.tm_s / 60, 'min')}` +
      (p.nHoles > 1 || p.fRapid > 0
        ? `\\\\t_{\\text{total}} = ${p.nHoles}\\times ${texNum(sol.tm_s / 60)}` +
          (p.fRapid > 0
            ? ` + ${p.nHoles}\\times\\frac{${texNum(p.Lcut + sol.approach)}}{${texNum(p.fRapid)}\\times ${texNum(p.N)}}${p.moveLen > 0 ? ` + \\frac{${texNum(p.moveLen)}}{${texNum(p.fRapid)}\\times ${texNum(p.N)}}` : ''}`
            : '') +
          ` = ${texQ(sol.tAll_s / 60, 'min')}`
        : ''),
    milling:
      nLine +
      fLine +
      `V = \\pi D N = ${texQ(sol.V_mmin, 'm/min')}, \\qquad v = f N n = ${texNum(p.f)}\\times ${texNum(p.N)}\\times ${texNum(p.zTeeth)} = ${texQ(sol.feedRate_mmmin, 'mm/min')}\\\\` +
      `\\text{MRR} = w d v = ${texNum(p.wMill)}\\times ${texNum(p.d)}\\times ${texNum(sol.feedRate_mmmin)} = ${texQ(sol.MRR_mm3min, 'mm^3/min')}, \\qquad t_c = 2f\\sqrt{\\frac{d}{D}} = ${texQ(sol.tcMill, 'mm')}\\\\` +
      `l_c = ${p.lcKalp ? '\\sqrt{D d}' : '\\sqrt{d(D - d)}'} = ${texQ(sol.approach, 'mm')}, \\qquad t = \\frac{l + l_c}{v} = \\frac{${texNum(p.Lcut)} + ${texNum(sol.approach)}}{${texNum(sol.feedRate_mmmin)}} = ${texQ(sol.tm_s / 60, 'min')}`,
    end_milling:
      nLine +
      fLine +
      `V = \\pi D N = ${texQ(sol.V_mmin, 'm/min')}, \\qquad v = f N n = ${texNum(p.f)}\\times ${texNum(p.N)}\\times ${texNum(p.zTeeth)} = ${texQ(sol.feedRate_mmmin, 'mm/min')}\\\\` +
      `\\text{MRR} = w d v = ${texNum(p.wMill)}\\times ${texNum(p.d)}\\times ${texNum(sol.feedRate_mmmin)} = ${texQ(sol.MRR_mm3min, 'mm^3/min')}\\\\` +
      (p.wMill >= p.D / 2 ? `w \\ge \\frac{D}{2} \\implies l_c = \\frac{D}{2} = ${texQ(sol.approach, 'mm')}` : `w < \\frac{D}{2} \\implies l_c = \\sqrt{D w - w^2} = ${texQ(sol.approach, 'mm')}`) +
      `, \\qquad t = \\frac{l + 2 l_c}{v} = \\frac{${texNum(p.Lcut)} + 2\\times ${texNum(sol.approach)}}{${texNum(sol.feedRate_mmmin)}} = ${texQ(sol.tm_s / 60, 'min')}`,
    face_milling:
      nLine +
      fLine +
      `V = \\pi D N = ${texQ(sol.V_mmin, 'm/min')}, \\qquad v = f N n = ${texQ(sol.feedRate_mmmin, 'mm/min')}, \\qquad \\text{MRR} = w d v = ${texQ(sol.MRR_mm3min, 'mm^3/min')}\\\\` +
      `l_c = \\frac{D}{2} = ${texQ(sol.approach, 'mm')} \\;(\\text{both ends}), \\qquad t = \\frac{l + 2l_c}{v} = ${texQ(sol.tm_s / 60, 'min')}`,
    broaching:
      `n_{\\text{teeth}} = \\left\\lceil\\frac{d}{f}\\right\\rceil = ${sol.teeth}, \\qquad n_{\\text{engaged}} = \\left\\lfloor\\frac{l}{p}\\right\\rfloor = ${sol.engaged}\\\\` +
      `\\text{MRR} = n_{\\text{engaged}}\\,w f V = ${texQ(sol.MRR_mm3min, 'mm^3/min')}, \\qquad t = \\frac{n_{\\text{teeth}} p + l}{V} = ${texQ(sol.tm_s, 's')}`,
  };
  if (p.mode === 'passes') steps.push(...passSteps(p, p.plan as PassPlan));
  else steps.push({
    title: '1. Cutting speed, material removal rate & machining time',
    tex: kin[p.mode],
    note:
      p.mode === 'milling'
        ? `${p.climb ? 'Climb (down) milling: the teeth enter at the top of the uncut layer, chips start thick.' : 'Conventional (up) milling: the teeth enter at the finished surface, chips start at zero thickness.'} Same MRR and time either way.`
        : p.mode === 'grooving'
          ? cutOff
            ? 'd = D/2: the part is cut off when the tool reaches the axis (V → 0 there).'
            : 'The tool plunges radially; its width w is the width of the groove.'
          : p.mode === 'end_milling'
            ? 'The cutter enters and leaves the part, so l_c counts at both ends. d = axial depth, w = radial depth of cut.'
            : p.mode === 'drilling' && p.drillPath !== 'point'
              ? `The drill starts h = ${fmt(p.hClear, 4)} mm above the surface and covers this way at the cutting feed.${p.drillPath === 'clearance' ? ' The drill point is not counted.' : ''}`
              : avg
                ? 'The cutting speed is taken at the mean diameter D_avg. It is also the speed for the tool life.'
                : undefined,
  });

  const omegaTex = `\\omega = \\frac{2\\pi N}{60} = ${texQ((2 * Math.PI * p.N) / 60, 'rad/s')}`;
  steps.push({
    title: `${k(2)}. Cutting power, torque & cutting force${p.mode === 'passes' ? ' (first pass)' : ''}`,
    tex: p.powerFromFc
      ? `P = F_c V_{\\text{avg}} = ${texNum(p.FcGiven)}\\times ${texQ(sol.Vavg_ms, 'm/s')} = ${texScaled(Pscaled)}, \\qquad P_{\\text{motor}} = \\frac{P}{\\eta} = ${texScaled(Pg)}\\\\` +
        (p.mode === 'broaching' ? '' : `\\text{Torque} = F_c\\frac{D_{\\text{avg}}}{2} = ${texQ(sol.Torque_Nm, 'N·m')}, \\qquad P = \\text{Torque}\\cdot\\omega, \\;${omegaTex}\\\\`) +
        `u_t = \\frac{P}{\\text{MRR}} = ${texQ(sol.utUsed, 'W·s/mm³')}`
      : `P = u_t\\,\\text{MRR} = ${texQ(p.ut, 'W·s/mm³')}\\times ${texQ(sol.MRR_mm3s, 'mm^3/s')} = ${texScaled(Pscaled)}, \\qquad P_{\\text{motor}} = \\frac{P}{\\eta} = ${texScaled(Pg)}\\\\` +
        (p.mode === 'broaching'
          ? `F_c = \\frac{P}{V} = ${texScaled(Fscaled)}`
          : `\\text{Torque} = \\frac{P}{\\omega} = \\frac{${texNum(sol.Pc)}}{2\\pi\\times ${texNum(p.N)}/60} = ${texQ(sol.Torque_Nm, 'N·m')}, \\qquad F_c = \\frac{2\\,\\text{Torque}}{D_{\\text{avg}}} = \\frac{P}{V_{\\text{avg}}} = ${texScaled(Fscaled)}`),
    note: p.powerFromFc
      ? `Torque = F_c·D/2, Power = Torque·ω${p.mode === 'broaching' ? '' : ` (lever arm D_avg/2 = ${fmt(sol.Davg / 2, 4)} mm)`}.`
      : 'u_t comes from the selected material (editable in Material Properties). Torque = F_c·D_avg/2, Power = Torque·ω.',
  });

  const turnLike = p.mode === 'turning' || p.mode === 'passes' || p.mode === 'boring' || p.mode === 'facing' || p.mode === 'grooving' || p.mode === 'taper';
  steps.push({
    title: `${k(3)}. Chip formation (Merchant)`,
    tex:
      `\\beta = \\tan^{-1}\\mu = ${texQ(sol.betaDeg, '^\\circ')}, \\qquad \\phi = 45^\\circ + \\frac{\\alpha}{2} - \\frac{\\beta}{2} = ${texQ(sol.phiDeg, '^\\circ')}\\\\` +
      `r_c = \\frac{t_0}{t_c} = \\frac{\\sin\\phi}{\\cos(\\phi - \\alpha)} = ${texNum(sol.rc)}, \\qquad \\gamma = \\cot\\phi + \\tan(\\phi - \\alpha) = ${texNum(sol.gammaShear)}` +
      (turnLike
        ? `\\\\t_c = \\frac{f}{r_c} = ${texQ(sol.tc, 'mm')}, \\qquad F_t = F_c\\tan(\\beta - \\alpha) = ${texScaled(scaleForce(sol.Ft))}, \\qquad \\tau_s = \\frac{(F_c\\cos\\phi - F_t\\sin\\phi)\\sin\\phi}{w t_0} = ${texQ(sol.tauS, 'MPa')}`
        : ''),
    note: turnLike
      ? `Orthogonal-cutting approximation: t₀ = f, width w = ${p.mode === 'grooving' ? 'tool width' : p.mode === 'taper' ? 'mean depth (D₀ − D₁)/4' : p.mode === 'passes' ? 'd of the first pass' : 'd'}.`
      : undefined,
  });

  if (life) steps.push({
    title: `${k(4)}. Tool life (Taylor)`,
    tex:
      (tests(v)
        ? `n = \\frac{\\ln(V_1/V_2)}{\\ln(T_2/T_1)} = \\frac{\\ln(${texNum(num(v, 'VT1'))}/${texNum(num(v, 'VT2'))})}{\\ln(${texNum(num(v, 'TT2'))}/${texNum(num(v, 'TT1'))})} = ${texNum(p.n_taylor)}, \\qquad C = V_1 T_1^n = ${texNum(num(v, 'VT1'))}\\times ${texNum(num(v, 'TT1'))}^{${texNum(p.n_taylor)}} = ${texQ(p.C_taylor, 'm/min')}\\\\`
        : '') +
      `V T^n = C \\implies T = \\left(\\frac{C}{V}\\right)^{1/n} = \\left(\\frac{${texNum(p.C_taylor)}}{${texNum(sol.V_tool)}}\\right)^{1/${texNum(p.n_taylor)}} = ${texQ(sol.T_life_min, 'min')}\\\\` +
      `\\text{parts per tool edge} = \\frac{T}{${p.mode === 'passes' ? 'n t' : 't'}} = ${texNum(sol.partsPerTool)}` +
      (want > 0 ? `\\\\T = ${texQ(want, 'min')} \\implies V = \\frac{C}{T^n} = \\frac{${texNum(p.C_taylor)}}{${texNum(want)}^{${texNum(p.n_taylor)}}} = ${texQ(p.C_taylor / Math.pow(want, p.n_taylor), 'm/min')}` : ''),
    note: p.mode === 'passes' ? `Tool life of the ${(p.plan as PassPlan).groups[0].kind === 'rough' ? 'roughing' : 'finishing'} tool at V = π·D_avg·N of its passes.` : undefined,
  });

  if (life && sol.T_life_min < 5) warnings.push({ level: 'warn', message: `Short tool life T = ${fmt(sol.T_life_min, 3)} min at V = ${fmt(sol.V_tool, 3)} m/min: lower the speed or use a better tool grade (larger C).` });
  if (sol.phiDeg <= 0) warnings.push({ level: 'error', message: 'The shear angle is not positive: check the rake angle and the friction coefficient.' });
  if ((p.mode === 'milling' || p.mode === 'end_milling') && p.climb) warnings.push({ level: 'info', message: 'Climb milling needs a rigid machine without backlash in the table feed (the cutter pulls the work in).' });

  const perPart = ['facing', 'grooving', 'threading', 'taper'].includes(p.mode);
  const outputs: OutputValue[] = [
    ...(p.mode === 'passes' ? passOutputs(p.plan as PassPlan) : []),
    ...(p.fromV && p.mode !== 'passes' ? [{ key: 'N', label: 'Spindle speed', symbol: 'N', value: p.N, unit: 'rpm', primary: true }] : []),
    ...(isMilling(p.mode) && str(v, 'feedBasis') === 'table' ? [{ key: 'f', label: 'Feed per tooth', symbol: 'f', value: p.f, unit: 'mm/tooth', primary: true }] : []),
    ...(p.mode === 'passes' ? [] : avg ? [{ key: 'Vavg', label: 'Cutting speed (at D_avg)', symbol: 'V', value: sol.V_tool, unit: 'm/min', primary: true }] : []),
    { key: 'V', label: p.mode === 'broaching' ? 'Cutting speed' : p.mode === 'boring' ? 'Largest cutting speed (final bore)' : avg ? 'Largest cutting speed (at D₀)' : 'Cutting speed (max)', symbol: avg ? 'V_{\\max}' : 'V', value: sol.V_mmin, unit: 'm/min', primary: !avg },
    { key: 'MRR', label: p.mode === 'passes' ? 'Material removal rate, first pass' : perPart ? 'Material removal rate (average)' : 'Material removal rate', symbol: '\\text{MRR}', value: sol.MRR_mm3min / 1000, unit: 'cm³/min', primary: true },
    ...(p.mode === 'passes'
      ? []
      : [
          { key: 'tm', label: p.mode === 'drilling' && p.nHoles > 1 ? 'Machining time, one hole' : 'Machining time', symbol: 't', value: sol.tm_s, unit: 's' },
          { key: 'tmin', label: p.mode === 'drilling' && p.nHoles > 1 ? 'Machining time, one hole (in minutes)' : 'Machining time (in minutes)', symbol: 't', value: sol.tm_s / 60, unit: 'min' },
          ...(p.mode === 'broaching' ? [] : [{ key: 'vf', label: 'Feed speed', symbol: 'v_f', value: sol.feedRate_mmmin, unit: 'mm/min' }]),
        ]),
    ...(p.mode === 'drilling' && (p.nHoles > 1 || p.fRapid > 0) ? [{ key: 'tAll', label: `Total time, ${p.nHoles} ${p.nHoles > 1 ? 'holes' : 'hole'}`, symbol: 't_{\\text{total}}', value: sol.tAll_s / 60, unit: 'min', primary: true }] : []),
    { key: 'Pc', label: p.mode === 'passes' ? 'Largest cutting power (first pass)' : 'Cutting power', symbol: 'P_c', value: Pscaled.value, unit: Pscaled.unit, primary: true },
    { key: 'Pg', label: 'Motor power', symbol: 'P_{\\text{motor}}', value: Pg.value, unit: Pg.unit },
    { key: 'Fc', label: 'Cutting force', symbol: 'F_c', value: Fscaled.value, unit: Fscaled.unit, primary: true },
    ...(p.mode === 'broaching' ? [] : [{ key: 'T', label: 'Spindle torque', symbol: 'T', value: sol.Torque_Nm, unit: 'N·m' }]),
    ...(p.powerFromFc ? [{ key: 'ut', label: 'Specific energy (P/MRR)', symbol: 'u_t', value: sol.utUsed, unit: 'W·s/mm³' }] : []),
    ...(p.mode === 'milling' ? [{ key: 'tc', label: 'Undeformed chip thickness', symbol: 't_c', value: sol.tcMill, unit: 'mm' }, { key: 'lc', label: 'Cutter approach', symbol: 'l_c', value: sol.approach, unit: 'mm' }] : []),
    ...(p.mode === 'end_milling' ? [{ key: 'lc', label: 'Cutter overtravel at each end', symbol: 'l_c', value: sol.approach, unit: 'mm' }] : []),
    ...(p.mode === 'threading' ? [{ key: 'h', label: 'Thread depth', symbol: 'h', value: sol.threadDepth, unit: 'mm' }] : []),
    ...(p.mode === 'taper' ? [{ key: 'theta', label: 'Taper half-angle', symbol: '\\theta', value: sol.taperDeg, unit: '°' }] : []),
    ...(turnLike ? [{ key: 'Ft', label: 'Thrust force (Merchant)', symbol: 'F_t', value: scaleForce(sol.Ft).value, unit: scaleForce(sol.Ft).unit }] : []),
    { key: 'phi', label: 'Shear angle', symbol: '\\phi', value: sol.phiDeg, unit: '°' },
    { key: 'rc', label: 'Chip thickness ratio', symbol: 'r_c', value: sol.rc },
    ...(tests(v) ? [{ key: 'nT', label: 'Taylor exponent', symbol: 'n', value: p.n_taylor, primary: true }, { key: 'CT', label: 'Taylor constant', symbol: 'C', value: p.C_taylor, unit: 'm/min', primary: true }] : []),
    ...(life ? [{ key: 'Tlife', label: 'Tool life', symbol: 'T', value: sol.T_life_min, unit: 'min', primary: true }] : []),
    ...(want > 0 ? [{ key: 'VT', label: `Cutting speed for T = ${fmt(want, 4)} min`, symbol: 'V', value: p.C_taylor / Math.pow(want, p.n_taylor), unit: 'm/min', primary: true }] : []),
  ];
  return { ok: true, outputs, steps, warnings };
}

function charts(v: Values, m: Material): ChartSpec[] {
  const p = readMach(v, m);
  if (!compute(v, m).ok) return [];
  const sol = solveMachining(p);
  if (p.mode === 'economics') {
    const tl = num(v, 'tLoad');
    const tc = num(v, 'tChange');
    const Co = num(v, 'CoRate');
    const Ct = num(v, 'CtEdge');
    const ToptCost = (1 / p.n_taylor - 1) * (tc + Ct / Co);
    const VoptCost = p.C_taylor / Math.pow(ToptCost, p.n_taylor);
    const ToptProd = (1 / p.n_taylor - 1) * tc;
    const VoptProd = p.C_taylor / Math.pow(ToptProd, p.n_taylor);
    const Vs = linspace(VoptCost * 0.45, VoptProd * 1.45, 70);
    const tmAt = (V: number) => (Math.PI * p.D * p.Lcut) / (1000 * p.f * V);
    const lifeAt = (V: number) => Math.pow(p.C_taylor / V, 1 / p.n_taylor);
    return [
      {
        id: 'mach-econ-cost',
        title: 'Cost & Time per Piece vs. Cutting Speed (High-Efficiency Range)',
        xLabel: 'Cutting speed V (m/min)',
        yLabel: 'Cost per part ($/part)',
        series: [
          {
            label: 'Total cost C_p(V)',
            points: Vs.map((V) => {
              const tm = tmAt(V);
              const T = lifeAt(V);
              return [V, Co * tl + Co * tm + (Co * tc + Ct) * (tm / T)];
            }),
          },
          {
            label: 'Machining + handling (no tool wear)',
            points: Vs.map((V) => [V, Co * (tl + tmAt(V))]),
            dashed: true,
          },
        ],
        markers: [[VoptProd, Co * tl + Co * tmAt(VoptProd) + (Co * tc + Ct) * (tmAt(VoptProd) / ToptProd)]],
        marker: [VoptCost, Co * tl + Co * tmAt(VoptCost) + (Co * tc + Ct) * (tmAt(VoptCost) / ToptCost)],
      },
    ];
  }
  if (p.mode === 'broaching') {
    // every step of the pitch puts one tooth more into the cut
    const Ls = linspace(0, p.Lcut * 2, 200);
    return [
      {
        id: 'mach-broach-force',
        title: 'Cutting Force vs. Length of Cut',
        xLabel: 'Length of cut l (mm)',
        yLabel: 'Cutting force F_c (kN)',
        series: [{ label: 'F_c(l)', points: Ls.map((l) => [l, (Math.max(1, Math.floor(l / p.pitch)) * sol.Fc) / sol.engaged / 1000]) }],
        marker: [p.Lcut, sol.Fc / 1000],
      },
    ];
  }
  const ns = linspace(Math.max(1, p.N * 0.4), p.N * 1.8, 60);
  const life: [number, number][] = [];
  const pow: [number, number][] = [];
  for (const n of ns) {
    const s = solveMachining(p, n);
    life.push([s.V_tool, s.T_life_min]);
    pow.push([s.V_tool, s.Pc / 1000]);
  }
  const cap = Math.max(5 * sol.T_life_min, 30);
  return [
    {
      id: 'mach-taylor',
      title: 'Tool Life vs. Cutting Speed (V Tⁿ = C)',
      xLabel: 'Cutting speed V (m/min)',
      yLabel: 'Tool life T (min)',
      series: [{ label: 'T(V)', points: life.map(([x, y]) => [x, Math.min(cap, y)]) }],
      marker: [sol.V_tool, Math.min(cap, sol.T_life_min)],
    },
    {
      id: 'mach-power',
      title: 'Cutting Power vs. Cutting Speed',
      xLabel: 'Cutting speed V (m/min)',
      yLabel: 'Cutting power P_c (kW)',
      series: [{ label: 'P_c(V)', points: pow }],
      marker: [sol.V_tool, sol.Pc / 1000],
    },
  ];
}

const econInputs = (v: Values): EconInputs => ({ tl: num(v, 'tLoad'), tc: num(v, 'tChange'), Co: num(v, 'CoRate'), Ct: num(v, 'CtEdge'), rNose: num(v, 'rNose') });

function MachiningView({ values, material, progress, result }: ViewProps) {
  if (!result.ok) return <div className="view-empty">{tr('Adjust cutting parameters to preview the machining simulation.')}</div>;
  const p = readMach(values, material);
  const sol = solveMachining(p);
  const d = machiningDrawing(p, sol, progress, econInputs(values));
  const named = usesMaterial(machiningModule, values);
  return (
    <div className="proc-view">
      <Sheet W={MACH_W} H={d.H} view={d.view} scale={d.scale} pal={getMetalPalette(material, false)} shapes={d.shapes} label={`Machining (${p.mode})${named ? ` of ${material.name}` : ''}`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={named ? [['Material', material.name], ...d.hud] : d.hud} />
    </div>
  );
}

export const machiningModule: ProcessModule = {
  id: 'machining',
  name: 'Machining (Turning, Taper, Facing, Grooving, Threading, Boring, Drilling, Milling & Broaching)',
  category: 'machining',
  chapter: 'Machining',
  summary:
    'Cutting speed V = πDN (given N or V), feed rate, material removal rate and machining time for turning ' +
    '(V at the mean diameter), turning in roughing and finishing passes, taper turning, facing, grooving / cut-off, threading, boring, drilling ' +
    '(point allowance or starting height, several holes), slab milling (conventional or climb, l_c = √(Dd), chip thickness t_c = 2f√(d/D)), ' +
    'end milling, face milling and broaching; power P = u_t·MRR or from a given cutting force (Torque = F_c·D_avg/2, Power = Torque·ω), motor power, ' +
    'Merchant shear angle, chip ratio, thrust force and shear stress; Taylor tool life V·Tⁿ = C (also from two tests) and parts per edge.',
  inputs,
  materialProps,
  defaultMaterial: 'steel1045',
  starts: {
    grooving: { values: { d: 5, wMill: 4, f: 0.1, N: 500 } },
    drilling: { values: { D: 12, Lcut: 40, N: 800, Vin: 30, f: 0.2, C_taylor: 45, n_taylor: 0.125 } }, // high-speed steel drill
    end_milling: { values: { D: 20, zTeeth: 4, wMill: 8, d: 10, f: 0.05, N: 2000 } },
    broaching: { values: { Lcut: 60, wMill: 10, d: 2.5, f: 0.05 } },
  },
  compute,
  duration: (v, m) => solveMachining(readMach(v, m)).tm_s,
  timeAt: (v, m, progress) => {
    const p = readMach(v, m);
    return p.mode === 'passes' ? 60 * passTime(p.plan as PassPlan, passFrame(p, progress)) : progress * solveMachining(p).tm_s;
  },
  charts,
  solid: (v, m, progress, opts) => {
    const p = readMach(v, m);
    return machiningSolid(p, solveMachining(p), progress, opts, econInputs(v));
  },
  practice: (op) => ({
    keep: ['point'],
    together: ['VT1', 'VT2'],
    still: ['VT1', 'TT1', 'VT2', 'TT2'],
    silent: ['speedBasis', 'feedBasis', 'taylorFrom', 'powerBasis'],
    ...(op === 'broaching' && { ask: ['MRR', 'Pc', 'Fc'] }),
    ...(['turning', 'taper', 'boring', 'passes'].includes(op) && { facts: [{ label: 'Cutting speed for the tool life', value: 'at the average diameter', for: ['Tlife'] }] }),
    ...(['facing', 'grooving', 'threading'].includes(op) && { facts: [{ label: 'Cutting speed for the tool life', value: 'at the outer diameter', for: ['Tlife'] }] }),
  }),
  View: MachiningView,
};
