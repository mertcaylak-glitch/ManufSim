import type {
  ChartSpec,
  ComputeResult,
  InputField,
  ProcessModule,
  Step,
  Values,
  ViewProps,
} from '../../core/types';
import { fmt, scaleForce, texNum, texQ, texScaled } from '../../core/format';
import { DEG, linspace } from '../../core/numeric';
import { num, str, usesMaterial } from '../../core/values';
import type { Material, MaterialGroup, MaterialPropKey } from '../../materials/materials';
import { getMetalPalette } from '../../core/colormap';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { plasticsDrawing } from './draw';
import { W } from './frames';
import { handling, wallModel, wallTime } from './scene';
import { plasticsSolid } from './solid';
import { tr } from '../../i18n';

/**
 * Processes for Plastics & Reinforced Composites (Kalpakjian Ch. 10).
 */

type PlasticMode =
  | 'injection'
  | 'blow_molding'
  | 'thermoforming'
  | 'extrusion_poly'
  | 'blown_film'
  | 'compression_molding'
  | 'viscosity'
  | 'composite_rom';

const isMold = (v: Values) => ['injection', 'blow_molding', 'thermoforming', 'compression_molding'].includes(str(v, 'mode'));
const isExt = (v: Values) => str(v, 'mode') === 'extrusion_poly';
const isFilm = (v: Values) => str(v, 'mode') === 'blown_film';
const isVisc = (v: Values) => str(v, 'mode') === 'viscosity';
const isComp = (v: Values) => str(v, 'mode') === 'composite_rom';

/** What can be processed; thermoplastics in all other operations. */
const GROUPS: Record<string, MaterialGroup[]> = {
  compression_molding: ['Thermosets & Elastomers', 'Composites & Fibers'],
  composite_rom: ['Thermoplastics', 'Thermosets & Elastomers'],
};

const inputs: InputField[] = [
  {
    key: 'mode',
    label: 'Polymer / composite process',
    group: 'Process Selection',
    kind: 'select',
    default: 'injection',
    options: [
      { value: 'injection', label: 'Polymer Injection Molding (reciprocating screw)' },
      { value: 'blow_molding', label: 'Extrusion Blow Molding (parison inflation)' },
      { value: 'thermoforming', label: 'Vacuum Thermoforming (heated sheet draw)' },
      { value: 'extrusion_poly', label: 'Single-Screw Polymer Extruder (drag/back-pressure flow & die swell)' },
      { value: 'blown_film', label: 'Blown-Film Extrusion (BUR, draw-down & film thickness)' },
      { value: 'compression_molding', label: 'Compression Molding (thermoset charge, flash/positive)' },
      { value: 'viscosity', label: 'Polymer Melt Viscosity (τ = η γ̇, shear thinning)' },
      { value: 'composite_rom', label: 'Fiber-Reinforced Composite Mechanics (Rule of Mixtures)' },
    ],
  },
  // Molding parameters
  { key: 'AprojMold', label: 'Projected area (cavity + runners)', symbol: 'A_{\\text{proj}}', unit: 'cm²', group: 'Molding Parameters', kind: 'number', min: 1, max: 10000, default: 180, showIf: isMold },
  { key: 'pInj', label: 'Cavity injection pressure', symbol: 'p_{\\text{inj}}', unit: 'MPa', group: 'Molding Parameters', kind: 'number', min: 1, max: 400, default: 85, showIf: (v) => str(v, 'mode') === 'injection' },
  { key: 'pBlow', label: 'Blow (air) pressure', symbol: 'p_{\\text{blow}}', unit: 'MPa', group: 'Molding Parameters', kind: 'number', min: 0.05, max: 5, default: 0.5, showIf: (v) => str(v, 'mode') === 'blow_molding' },
  { key: 'pVac', label: 'Vacuum pressure difference', symbol: '\\Delta p', unit: 'MPa', group: 'Molding Parameters', kind: 'number', min: 0.001, max: 0.101, default: 0.08, showIf: (v) => str(v, 'mode') === 'thermoforming' },
  { key: 'pComp', label: 'Compression molding pressure', symbol: 'p_{\\text{comp}}', unit: 'MPa', group: 'Molding Parameters', kind: 'number', min: 1, max: 150, default: 25, showIf: (v) => str(v, 'mode') === 'compression_molding' },
  { key: 'sWall', label: 'Maximum part wall thickness', symbol: 's_{\\max}', unit: 'mm', group: 'Molding Parameters', kind: 'number', min: 0.4, max: 20, default: 2.5, showIf: isMold },
  { key: 'tCure', label: 'Curing time at the mold temperature', symbol: 't_{\\text{cure}}', unit: 's', group: 'Molding Parameters', kind: 'number', min: 0, max: 3600, default: 60, help: 'About 0.5–5 min, depending on the resin and the wall thickness.', showIf: (v) => str(v, 'mode') === 'compression_molding' },
  // Polymer extruder parameters
  { key: 'Dscrew', label: 'Screw barrel diameter', symbol: 'D', unit: 'mm', group: 'Extruder Parameters', kind: 'number', min: 15, max: 300, default: 60, showIf: isExt },
  { key: 'Lscrew', label: 'Metering section length', symbol: 'L', unit: 'mm', group: 'Extruder Parameters', kind: 'number', min: 50, max: 4000, default: 600, showIf: isExt },
  { key: 'Hchan', label: 'Channel flight depth', symbol: 'H', unit: 'mm', group: 'Extruder Parameters', kind: 'number', min: 0.5, max: 20, default: 3.5, showIf: isExt },
  { key: 'thetaHelix', label: 'Screw helix angle', symbol: '\\theta', unit: '°', group: 'Extruder Parameters', kind: 'number', min: 8, max: 35, default: 17.7, help: 'Standard square-pitch screw: θ ≈ 17.7°.', showIf: isExt },
  { key: 'Nscrew', label: 'Screw rotational speed', symbol: 'N', unit: 'rpm', group: 'Extruder Parameters', kind: 'number', min: 5, max: 300, default: 60, showIf: isExt },
  { key: 'pDieExt', label: 'Die head pressure', symbol: '\\Delta p', unit: 'MPa', group: 'Extruder Parameters', kind: 'number', min: 0.5, max: 80, default: 15, showIf: isExt },
  { key: 'dieSwell', label: 'Die swell ratio (D_ext / D_die)', symbol: 'B_{\\text{swell}}', group: 'Extruder Parameters', kind: 'number', min: 1, max: 2.5, default: 1.25, help: 'Viscoelastic recovery expands extrudate exiting the die.', showIf: isExt },
  // Blown film parameters
  { key: 'DdieFilm', label: 'Annular die diameter', symbol: 'D_d', unit: 'mm', group: 'Blown-Film Parameters', kind: 'number', min: 20, max: 1000, default: 120, showIf: isFilm },
  { key: 'tDieFilm', label: 'Die gap thickness', symbol: 't_d', unit: 'mm', group: 'Blown-Film Parameters', kind: 'number', min: 0.2, max: 5, default: 1.2, showIf: isFilm },
  { key: 'BUR', label: 'Blow-up ratio (D_bubble / D_d)', symbol: '\\text{BUR}', group: 'Blown-Film Parameters', kind: 'number', min: 1, max: 5, default: 2.5, showIf: isFilm },
  { key: 'DDR', label: 'Draw-down ratio (v_nip / v_die)', symbol: '\\text{DDR}', group: 'Blown-Film Parameters', kind: 'number', min: 1, max: 40, default: 12, showIf: isFilm },
  // Viscosity parameters
  { key: 'vPlate', label: 'Moving plate velocity', symbol: 'v', unit: 'mm/s', group: 'Rheology Parameters', kind: 'number', min: 1, max: 5000, default: 200, showIf: isVisc },
  { key: 'yGap', label: 'Channel / film gap height', symbol: 'y', unit: 'mm', group: 'Rheology Parameters', kind: 'number', min: 0.05, max: 20, default: 0.5, showIf: isVisc },
  // Composite parameters
  { key: 'Vf', label: 'Fiber volume fraction', symbol: 'V_f', group: 'Composite Parameters', kind: 'number', min: 0.05, max: 0.85, default: 0.6, showIf: isComp },
  { key: 'Ef', label: 'Reinforcing fiber modulus', symbol: 'E_f', unit: 'GPa', group: 'Composite Parameters', kind: 'number', min: 10, max: 1000, default: 230, help: 'E-glass ≈ 72 GPa · Aramid ≈ 130 GPa · Carbon/Graphite ≈ 230–390 GPa.', showIf: isComp },
  { key: 'rhoF', label: 'Fiber density', symbol: '\\rho_f', unit: 'kg/m³', group: 'Composite Parameters', kind: 'number', min: 1000, max: 4000, default: 1780, showIf: isComp },
];

function compute(v: Values, m: Material): ComputeResult {
  const mode = str(v, 'mode') as PlasticMode;
  const poly = m.polymer ?? { Tg: 100, alphaTh: 0.1, etaRef: 200, powerIndex: 0.5, Tproc: 220, Teject: 80, cte: 80, kind: 'thermoplastic_amorphous' };
  const steps: Step[] = [];

  if (isMold(v)) {
    const A_cm2 = num(v, 'AprojMold');
    const A_mm2 = A_cm2 * 100;
    const p =
      mode === 'injection'
        ? num(v, 'pInj')
        : mode === 'blow_molding'
          ? num(v, 'pBlow')
          : mode === 'compression_molding'
            ? num(v, 'pComp')
            : num(v, 'pVac');
    const pSym =
      mode === 'injection'
        ? 'p_{\\text{inj}}'
        : mode === 'blow_molding'
          ? 'p_{\\text{blow}}'
          : mode === 'compression_molding'
            ? 'p_{\\text{comp}}'
            : '\\Delta p';
    const s = num(v, 'sWall');
    const alpha = poly.alphaTh;
    const Fclamp = p * A_mm2;
    const Fscaled = scaleForce(Fclamp);
    const tonnes = Fclamp / 9810;
    const cures = mode === 'compression_molding';
    const oneFace = mode === 'blow_molding' || mode === 'thermoforming';
    const tCool = wallTime(mode, s, alpha);
    const tCure = cures ? num(v, 'tCure') : 0;
    const tCycle = tCool + tCure + handling(mode);
    const wm = wallModel(poly, m.Tm);
    const t = cures ? 't_{\\text{heat}}' : 't_{\\text{cool}}';
    const wall = (x: string) => (oneFace ? `(2\\times ${x})^2` : `${x}^2`);

    steps.push({
      title: '1. Required mold clamping force & press tonnage',
      tex: `F_{\\text{clamp}} = ${pSym} A_{\\text{proj}} = ${texQ(p, 'MPa')}\\times ${texQ(A_mm2, 'mm^2')} = ${texScaled(Fscaled)} \\approx ${texQ(tonnes, 't')}`,
    });
    steps.push({
      title: cures ? '2. Heating and curing in the hot mold, cycle rate' : '2. Cooling of the wall by conduction, cycle rate',
      tex:
        `${t} \\approx 0.18\\frac{${wall('s_{\\max}')}}{\\alpha_{\\text{th}}} = 0.18\\frac{${wall(texNum(s))}}{${texNum(alpha)}} = ${texQ(tCool, 's')}\\\\` +
        `t_{\\text{cycle}} \\approx ${t} ${cures ? '+ t_{\\text{cure}} ' : ''}+ ${handling(mode)}\\,\\text{s} = ${texQ(tCycle, 's')} \\; (${texQ(3600 / tCycle, 'shots/h')})`,
      note: [
        `${m.name}: α_th = ${alpha} mm²/s.`,
        cures
          ? `The mold at ${poly.Tproc} °C heats the charge: after this time the middle of the wall has come about 4/5 of the way. Then the resin cures, which takes longer.`
          : oneFace
            ? 'The wall touches the mold on one side only, so it cools as slowly as a wall twice as thick between two cold faces.'
            : `The factor 0.18 belongs to a melt at ${poly.Tproc} °C, a mold at about ${fmt(wm.Tw, 2)} °C and ejection at ${poly.Teject} °C.`,
        cures ? '15 s are for loading, closing and ejecting.' : '4 s are for opening, ejecting and closing.',
      ].join(' '),
    });

    return {
      ok: true,
      outputs: [
        { key: 'F', label: 'Clamping force', symbol: 'F_{\\text{clamp}}', value: Fscaled.value, unit: Fscaled.unit, primary: true },
        { key: 'ton', label: 'Required press rating', symbol: 'F_{\\text{ton}}', value: tonnes, unit: 't', primary: true },
        { key: 'tCool', label: cures ? 'Heating time of the wall' : 'Part cooling time', symbol: t, value: tCool, unit: 's', primary: true },
        { key: 'tCycle', label: 'Cycle time', symbol: 't_{\\text{cycle}}', value: tCycle, unit: 's', primary: cures },
        { key: 'rate', label: 'Production rate', symbol: '\\dot{N}', value: 3600 / tCycle, unit: 'shots/h' },
      ],
      steps,
      warnings: [],
    };
  }

  if (mode === 'extrusion_poly') {
    const D = num(v, 'Dscrew') / 1000;
    const L = num(v, 'Lscrew') / 1000;
    const H = num(v, 'Hchan') / 1000;
    const th = num(v, 'thetaHelix') * DEG;
    const N = num(v, 'Nscrew') / 60; // rps
    const dp = num(v, 'pDieExt') * 1e6;
    const eta = poly.etaRef;
    const Qd = 0.5 * Math.PI * Math.PI * D * D * N * H * Math.sin(th) * Math.cos(th); // m³/s
    const Qp = (Math.PI * D * Math.pow(H, 3) * Math.pow(Math.sin(th), 2) * dp) / (12 * eta * L);
    const Qnet = Math.max(0, Qd - Qp);
    const Qcm3s = Qnet * 1e6;
    const mdotKgh = Qnet * m.density * 3600;
    const swell = num(v, 'dieSwell');
    steps.push({
      title: '1. Screw drag flow vs. die back-pressure flow',
      tex:
        `Q_d = \\tfrac{1}{2}\\pi^2 D^2 N H \\sin\\theta\\cos\\theta = ${texQ(Qd * 1e6, 'cm^3/s')}\\\\` +
        `Q_p = \\frac{\\pi D H^3 \\sin^2\\theta}{12\\,\\eta\\,L}\\Delta p = ${texQ(Qp * 1e6, 'cm^3/s')}, \\qquad ${Qp < Qd ? 'Q = Q_d - Q_p' : 'Q_p \\ge Q_d \\implies Q'} = ${texQ(Qcm3s, 'cm^3/s')}`,
      note: `Melt viscosity η ≈ ${eta} Pa·s at T_proc ≈ ${poly.Tproc} °C; die swell B = ${swell}.`,
    });
    return {
      ok: true,
      outputs: [
        { key: 'Qd', label: 'Drag flow rate', symbol: 'Q_d', value: Qd * 1e6, unit: 'cm³/s' },
        { key: 'Q', label: 'Net extruder output', symbol: 'Q', value: Qcm3s, unit: 'cm³/s', primary: true },
        { key: 'mdot', label: 'Mass throughput', symbol: '\\dot{m}', value: mdotKgh, unit: 'kg/h', primary: true },
        { key: 'swell', label: 'Die swell ratio', symbol: 'B', value: swell, unit: '' },
      ],
      steps,
      warnings: Qp >= Qd ? [{ level: 'warn', message: 'Back-pressure flow exceeds drag flow at this Δp — net throughput drops to zero.' }] : [],
    };
  }

  if (mode === 'blown_film') {
    const Dd = num(v, 'DdieFilm');
    const td = num(v, 'tDieFilm');
    const BUR = num(v, 'BUR');
    const DDR = num(v, 'DDR');
    const Df = Dd * BUR;
    const layFlat = (Math.PI * Df) / 2;
    const tf = td / (BUR * DDR);
    steps.push({
      title: '1. Bubble diameter, lay-flat width & final film thickness',
      tex:
        `D_f = \\text{BUR}\\cdot D_d = ${texNum(BUR)}\\times ${texNum(Dd)} = ${texQ(Df, 'mm')}, \\qquad W_{\\text{lay-flat}} = \\frac{\\pi D_f}{2} = ${texQ(layFlat, 'mm')}\\\\` +
        `t_f = \\frac{t_d}{\\text{BUR}\\cdot\\text{DDR}} = \\frac{${texNum(td)}}{${texNum(BUR)}\\times ${texNum(DDR)}} = ${texQ(tf * 1000, '\\mu m')}`,
    });
    return {
      ok: true,
      outputs: [
        { key: 'Df', label: 'Blown bubble diameter', symbol: 'D_f', value: Df, unit: 'mm', primary: true },
        { key: 'Wf', label: 'Lay-flat film width', symbol: 'W_f', value: layFlat, unit: 'mm' },
        { key: 'tf', label: 'Final film thickness', symbol: 't_f', value: tf * 1000, unit: 'μm', primary: true },
      ],
      steps,
      warnings: [],
    };
  }

  if (mode === 'viscosity') {
    const vp = num(v, 'vPlate');
    const y = num(v, 'yGap');
    const gammaDot = vp / y; // 1/s
    const etaApp = poly.etaRef * Math.pow(gammaDot / 1000, poly.powerIndex - 1);
    const tau = etaApp * gammaDot;
    steps.push({
      title: '1. Shear rate, shear-thinning apparent viscosity & shear stress',
      tex:
        `\\dot{\\gamma} = \\frac{dv}{dy} = \\frac{${texNum(vp)}}{${texNum(y)}} = ${texQ(gammaDot, 's^{-1}')}\\\\` +
        `\\eta_{\\text{app}} = \\eta_{\\text{ref}}\\left(\\frac{\\dot{\\gamma}}{1000}\\right)^{n_p - 1} = ${texNum(poly.etaRef)}\\left(\\frac{${texNum(gammaDot)}}{1000}\\right)^{${texNum(poly.powerIndex)} - 1} = ${texQ(etaApp, 'Pa\\cdot s')}, \\qquad \\tau = \\eta_{\\text{app}}\\dot{\\gamma} = ${texQ(tau / 1000, 'kPa')}`,
      note: `${m.name}: power-law index n_p = ${poly.powerIndex} (< 1 = pseudoplastic / shear-thinning).`,
    });
    return {
      ok: true,
      outputs: [
        { key: 'gdot', label: 'Shear rate', symbol: '\\dot{\\gamma}', value: gammaDot, unit: '1/s', primary: true },
        { key: 'eta', label: 'Apparent viscosity', symbol: '\\eta', value: etaApp, unit: 'Pa·s', primary: true },
        { key: 'tau', label: 'Melt shear stress', symbol: '\\tau', value: tau / 1000, unit: 'kPa', primary: true },
      ],
      steps,
      warnings: [],
    };
  }

  // composite_rom
  const Vf = num(v, 'Vf');
  const Vm = 1 - Vf;
  const Ef = num(v, 'Ef');
  const Em = m.E;
  const rhoF = num(v, 'rhoF');
  const EcL = Vf * Ef + Vm * Em;
  const EcT = 1 / (Vf / Ef + Vm / Em);
  const rhoC = Vf * rhoF + Vm * m.density;
  const specStiff = (EcL * 1e6) / rhoC; // kN·m/kg ≈ MN·m/t
  steps.push({
    title: '1. Rule of Mixtures — longitudinal & transverse modulus',
    tex:
      `E_{c,\\parallel} = V_f E_f + (1 - V_f) E_m = ${texNum(Vf)}(${texNum(Ef)}) + ${texNum(Vm)}(${texNum(Em)}) = ${texQ(EcL, 'GPa')}\\\\` +
      `E_{c,\\perp} = \\left(\\frac{V_f}{E_f} + \\frac{1 - V_f}{E_m}\\right)^{-1} = ${texQ(EcT, 'GPa')}`,
  });
  steps.push({
    title: '2. Composite density & specific modulus',
    tex: `\\rho_c = V_f \\rho_f + (1 - V_f)\\rho_m = ${texNum(Vf)}(${texNum(rhoF)}) + ${texNum(Vm)}(${texNum(m.density)}) = ${texQ(rhoC, 'kg/m^3')}, \\qquad \\frac{E_{c,\\parallel}}{\\rho_c} = ${texQ(specStiff / 1000, 'MN\\cdot m/kg')}`,
  });
  return {
    ok: true,
    outputs: [
      { key: 'EcL', label: 'Longitudinal modulus', symbol: 'E_{c,\\parallel}', value: EcL, unit: 'GPa', primary: true },
      { key: 'EcT', label: 'Transverse modulus', symbol: 'E_{c,\\perp}', value: EcT, unit: 'GPa', primary: true },
      { key: 'rhoC', label: 'Composite density', symbol: '\\rho_c', value: rhoC, unit: 'kg/m³' },
      { key: 'spec', label: 'Specific stiffness E/ρ', symbol: 'E/\\rho', value: specStiff / 1000, unit: 'MN·m/kg', primary: true },
    ],
    steps,
    warnings: [],
  };
}

function charts(v: Values, m: Material): ChartSpec[] {
  const mode = str(v, 'mode') as PlasticMode;
  const poly = m.polymer ?? { Tg: 100, alphaTh: 0.1, etaRef: 200, powerIndex: 0.5, Tproc: 220, Teject: 80, cte: 80, kind: 'thermoplastic_amorphous' };
  if (isMold(v)) {
    const s0 = num(v, 'sWall');
    const time = (s: number) => wallTime(mode, s, poly.alphaTh);
    const [what, symbol] = mode === 'compression_molding' ? ['Heating time', 't_heat'] : ['Cooling time', 't_cool'];
    return [
      {
        id: 'poly-cool',
        title: `${what.replace('time', 'Time')} vs. Wall Thickness s (${symbol} ∝ s²)`,
        xLabel: 'Wall thickness s (mm)',
        yLabel: `${what} ${symbol} (s)`,
        series: [{ label: `${symbol}(s)`, points: linspace(0.5, Math.max(6, 1.3 * s0), 45).map((s) => [s, time(s)]) }],
        marker: [s0, time(s0)],
      },
    ];
  }
  if (mode === 'extrusion_poly') {
    const D = num(v, 'Dscrew') / 1000;
    const L = num(v, 'Lscrew') / 1000;
    const H = num(v, 'Hchan') / 1000;
    const th = num(v, 'thetaHelix') * DEG;
    const N = num(v, 'Nscrew') / 60;
    const Qd = 0.5 * Math.PI * Math.PI * D * D * N * H * Math.sin(th) * Math.cos(th);
    const kP = (Math.PI * D * Math.pow(H, 3) * Math.pow(Math.sin(th), 2)) / (12 * poly.etaRef * L);
    const dps = linspace(0, Math.max(60, 1.2 * num(v, 'pDieExt')), 40);
    return [
      {
        id: 'poly-ext-q',
        title: 'Screw Characteristic: Output Q vs. Die Head Pressure Δp',
        xLabel: 'Die pressure Δp (MPa)',
        yLabel: 'Output Q (cm³/s)',
        series: [{ label: 'Q(Δp) = Q_d − Q_p', points: dps.map((dp) => [dp, Math.max(0, (Qd - kP * dp * 1e6) * 1e6)]) }],
        marker: [num(v, 'pDieExt'), Math.max(0, (Qd - kP * num(v, 'pDieExt') * 1e6) * 1e6)],
      },
    ];
  }
  if (mode === 'viscosity') {
    const g0 = num(v, 'vPlate') / num(v, 'yGap');
    const eta = (g: number) => poly.etaRef * Math.pow(g / 1000, poly.powerIndex - 1);
    const gs = linspace(Math.min(10, g0), Math.max(5000, 1.2 * g0), 80);
    return [
      {
        id: 'poly-visc',
        title: `Apparent Melt Viscosity vs. Shear Rate (${m.name})`,
        xLabel: 'Shear rate γ̇ (1/s)',
        yLabel: 'Apparent viscosity η (Pa·s)',
        series: [{ label: 'η(γ̇)', points: gs.map((g) => [g, eta(g)]) }],
        marker: [g0, eta(g0)],
      },
    ];
  }
  if (mode === 'composite_rom') {
    const Ef = num(v, 'Ef');
    const Em = m.E;
    const Vf = num(v, 'Vf');
    const vfs = linspace(0.05, 0.85, 45);
    return [
      {
        id: 'comp-rom',
        title: 'Composite Modulus vs. Fiber Volume Fraction V_f',
        xLabel: 'Fiber volume fraction V_f',
        yLabel: 'Composite modulus E_c (GPa)',
        series: [
          { label: 'Longitudinal E_c∥', points: vfs.map((vf) => [vf, vf * Ef + (1 - vf) * Em]) },
          { label: 'Transverse E_c⊥', points: vfs.map((vf) => [vf, 1 / (vf / Ef + (1 - vf) / Em)]), dashed: true },
        ],
        markers: [[Vf, Vf * Ef + (1 - Vf) * Em], [Vf, 1 / (Vf / Ef + (1 - Vf) / Em)]],
      },
    ];
  }
  return [];
}

function PlasticsView({ values, material, progress, result }: ViewProps) {
  if (!result.ok) return <div className="view-empty">{tr('Adjust inputs to a physically valid configuration to preview the simulation.')}</div>;
  const d = plasticsDrawing(values, material, progress);
  const named = usesMaterial(plasticsModule, values);
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={getMetalPalette(material, false)} shapes={d.shapes} label={`${str(values, 'mode').replace(/_/g, ' ')}${named ? ` of ${material.name}` : ''}`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={named ? [['Material', material.name], ...d.hud] : d.hud} />
    </div>
  );
}

export const plasticsModule: ProcessModule = {
  id: 'plastics',
  name: 'Polymer & Composite Processing (Molding, Extrusion, Film, Rheology, Composites)',
  category: 'polymer',
  chapter: 'Processes for Plastics',
  summary:
    'Polymer injection molding, extrusion blow molding, vacuum thermoforming, single-screw polymer extrusion ' +
    'with die swell, blown-film extrusion, compression molding, melt viscosity (τ = η γ̇) and fiber-reinforced composite Rule of Mixtures.',
  inputs,
  materialProps: (v) => (({ injection: ['Tm'], extrusion_poly: ['density'], composite_rom: ['E', 'density'] } as Record<string, MaterialPropKey[]>)[str(v, 'mode')] ?? []),
  // the constants of the melt come with the material; the film is calculated from its shape alone
  usesMaterial: (v) => !isFilm(v),
  allowedMaterialGroups: (op) => GROUPS[op] ?? ['Thermoplastics'],
  defaultMaterial: 'pp',
  starts: {
    blow_molding: { material: 'hdpe' },
    compression_molding: { material: 'phenolic' },
    composite_rom: { material: 'epoxy' },
  },
  compute,
  duration: () => 8,
  charts,
  // the cooling time is a rule of thumb, not a formula to calculate with
  practice: (op) => (['injection', 'blow_molding', 'thermoforming', 'compression_molding'].includes(op) ? { ask: ['F', 'ton'] } : {}),
  View: PlasticsView,
  solid: (v, m, progress, o) => plasticsSolid(v, m, progress, o),
  frame: (v, m, progress) => plasticsDrawing(v, m, progress).probe ?? {},
};
