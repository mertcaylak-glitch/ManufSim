import type {
  ChartSpec,
  ComputeResult,
  InputField,
  OutputValue,
  ProcessModule,
  Step,
  Values,
  Warning,
} from '../../core/types';
import { fmt, fmtScaled, scaleEnergy, scaleForce, scalePower, texNum, texQ, texScaled } from '../../core/format';
import { DEG, linspace } from '../../core/numeric';
import { str } from '../../core/values';
import type { Material, MaterialPropKey } from '../../materials/materials';
import {
  forceAt,
  geometryErrors,
  maxBilletDiameterForPress,
  maxRatioForPress,
  minProductForPress,
  pressureFor,
  readParams,
  solve,
  typicalMaxRatio,
  type ExtrusionParams,
  type Model,
} from './physics';
import { ExtrusionView } from './View';
import { extrusionProbe } from './scene';
import { extrusionSolid } from './solid';

const isCold = (v: Values) => str(v, 'temp') !== 'hot';
const typeIs = (v: Values, ...t: string[]) => t.includes(str(v, 'type'));
const profileShape = (v: Values) => !typeIs(v, 'tube', 'impact');

const inputs: InputField[] = [
  {
    key: 'type',
    label: 'Extrusion process variant',
    group: 'Process Configuration',
    kind: 'select',
    default: 'direct',
    options: [
      { value: 'direct', label: 'Direct (forward) extrusion — ram pushes billet through the die' },
      { value: 'indirect', label: 'Indirect (backward) extrusion — hollow ram, no container friction' },
      { value: 'hydrostatic', label: 'Hydrostatic extrusion — pressurized fluid around the billet' },
      { value: 'lateral', label: 'Lateral (side) extrusion — 90° side die orifice' },
      { value: 'impact', label: 'Impact (backward can) extrusion — punch forms a thin-walled can' },
      { value: 'tube', label: 'Tube extrusion over a mandrel — seamless hollow section' },
    ],
  },
  {
    key: 'temp',
    label: 'Thermal regime',
    group: 'Process Configuration',
    kind: 'select',
    default: 'cold',
    options: [
      { value: 'cold', label: 'Cold extrusion — strain hardening Ȳ = K εⁿ/(n+1)' },
      { value: 'hot', label: 'Hot extrusion — extrusion constant p = K_e ln R' },
    ],
  },
  {
    key: 'model',
    label: 'Pressure formulation (cold)',
    group: 'Process Configuration',
    kind: 'select',
    default: 'slab',
    showIf: isCold,
    help: 'The results panel also compares all formulations.',
    options: [
      { value: 'ideal', label: 'Case 1 · Ideal, frictionless: p = Ȳ ln R' },
      { value: 'slab', label: 'Case 2 · Slab method with die friction (μ, α)' },
      { value: 'empirical', label: 'Case 3 · Empirical: p = Ȳ (a + b ln R)' },
      { value: 'efficiency', label: 'Work split: redundant % of ideal + friction % of total' },
    ],
  },
  {
    key: 'k',
    label: 'Extrusion constant',
    symbol: 'K_e',
    unit: 'MPa',
    group: 'Process Configuration',
    kind: 'number',
    min: 1,
    max: 2000,
    default: 250,
    help: 'Read from the K_e–temperature chart; it already includes friction and redundant work.',
    showIf: (v) => !isCold(v),
  },
  {
    key: 'a',
    label: 'Empirical constant a',
    symbol: 'a',
    group: 'Process Configuration',
    kind: 'number',
    min: 0,
    max: 5,
    default: 0.8,
    help: 'Typical a ≈ 0.8.',
    showIf: (v) => isCold(v) && str(v, 'model') === 'empirical',
  },
  {
    key: 'b',
    label: 'Empirical constant b',
    symbol: 'b',
    group: 'Process Configuration',
    kind: 'number',
    min: 0,
    max: 5,
    default: 1.5,
    help: 'Typical b = 1.2–1.5.',
    showIf: (v) => isCold(v) && str(v, 'model') === 'empirical',
  },
  {
    key: 'redundant',
    label: 'Redundant work (% of ideal work)',
    symbol: 'w_r',
    unit: '%',
    group: 'Process Configuration',
    kind: 'number',
    min: 0,
    max: 300,
    default: 30,
    showIf: (v) => isCold(v) && str(v, 'model') === 'efficiency',
  },
  {
    key: 'friction',
    label: 'Friction work (% of total work)',
    symbol: 'w_f',
    unit: '%',
    group: 'Process Configuration',
    kind: 'number',
    min: 0,
    max: 90,
    default: 25,
    showIf: (v) => isCold(v) && str(v, 'model') === 'efficiency',
  },
  {
    key: 'D0',
    label: 'Billet / slug diameter',
    symbol: 'D_0',
    unit: 'mm',
    group: 'Billet & Product Geometry',
    kind: 'number',
    min: 1,
    max: 2000,
    default: 60,
  },
  {
    key: 'L0',
    label: 'Billet length (slug height for impact)',
    symbol: 'l_0',
    unit: 'mm',
    group: 'Billet & Product Geometry',
    kind: 'number',
    min: 1,
    max: 10000,
    default: 100,
  },
  {
    key: 'shape',
    label: 'Extruded cross-section',
    group: 'Billet & Product Geometry',
    kind: 'select',
    default: 'round',
    showIf: profileShape,
    options: [
      { value: 'round', label: 'Round rod (diameter D_f)' },
      { value: 'square', label: 'Square bar (side a)' },
      { value: 'rect', label: 'Rectangular bar (a × b)' },
      { value: 'area', label: 'Any profile (enter its area A_f)' },
    ],
  },
  {
    key: 'Df',
    label: 'Product diameter (tube: outer diameter)',
    symbol: 'D_f',
    unit: 'mm',
    group: 'Billet & Product Geometry',
    kind: 'number',
    min: 0.1,
    max: 1999,
    default: 15,
    showIf: (v) => typeIs(v, 'tube') || (profileShape(v) && str(v, 'shape') === 'round'),
  },
  {
    key: 'Dm',
    label: 'Mandrel diameter (tube bore)',
    symbol: 'D_m',
    unit: 'mm',
    group: 'Billet & Product Geometry',
    kind: 'number',
    min: 0.1,
    max: 1990,
    default: 10,
    help: 'The billet is pierced: A₀ = π(D₀² − D_m²)/4 and A_f = π(D_f² − D_m²)/4.',
    showIf: (v) => typeIs(v, 'tube'),
  },
  {
    key: 'Dp',
    label: 'Punch diameter (can inner diameter)',
    symbol: 'D_p',
    unit: 'mm',
    group: 'Billet & Product Geometry',
    kind: 'number',
    min: 0.1,
    max: 1999,
    default: 54,
    help: 'Can wall area A_f = π(D₀² − D_p²)/4; the punch force is F = p·πD_p²/4.',
    showIf: (v) => typeIs(v, 'impact'),
  },
  {
    key: 'sa',
    label: 'Section width / side',
    symbol: 'a',
    unit: 'mm',
    group: 'Billet & Product Geometry',
    kind: 'number',
    min: 0.1,
    max: 1999,
    default: 35,
    showIf: (v) => profileShape(v) && (str(v, 'shape') === 'square' || str(v, 'shape') === 'rect'),
  },
  {
    key: 'sb',
    label: 'Section thickness',
    symbol: 'b',
    unit: 'mm',
    group: 'Billet & Product Geometry',
    kind: 'number',
    min: 0.1,
    max: 1999,
    default: 15,
    showIf: (v) => profileShape(v) && str(v, 'shape') === 'rect',
  },
  {
    key: 'AfIn',
    label: 'Profile area (one port)',
    symbol: 'A_{f,1}',
    unit: 'mm²',
    group: 'Billet & Product Geometry',
    kind: 'number',
    min: 0.01,
    max: 2e6,
    default: 600,
    showIf: (v) => profileShape(v) && str(v, 'shape') === 'area',
  },
  {
    key: 'holes',
    label: 'Number of die ports (holes)',
    symbol: 'n_{\\text{ports}}',
    group: 'Billet & Product Geometry',
    kind: 'number',
    min: 1,
    max: 32,
    step: 1,
    default: 1,
    help: 'Multi-hole die: the total exit area is A_f = n_ports · A_f,1.',
    showIf: profileShape,
  },
  {
    key: 'alpha',
    label: 'Die half-angle',
    symbol: '\\alpha',
    unit: '°',
    group: 'Die & Friction',
    kind: 'number',
    min: 5,
    max: 89,
    default: 45,
    showIf: (v) => isCold(v) && str(v, 'model') === 'slab',
  },
  {
    key: 'mu',
    label: 'Die friction coefficient',
    symbol: '\\mu',
    group: 'Die & Friction',
    kind: 'number',
    min: 0,
    max: 1,
    default: 0.1,
    showIf: (v) => isCold(v) && str(v, 'model') === 'slab',
  },
  {
    key: 'container',
    label: 'Billet–container friction',
    group: 'Die & Friction',
    kind: 'select',
    default: 'off',
    help: 'Adds Δp = Ȳ·2l/D₀ (sticking friction on the container wall), largest at the start of the stroke. The empirical formula already contains container friction.',
    showIf: (v) => isCold(v) && typeIs(v, 'direct', 'lateral', 'tube'),
    options: [
      { value: 'off', label: 'Not included (lubricated container)' },
      { value: 'on', label: 'Include container friction Δp = Ȳ·2l/D₀' },
    ],
  },
  {
    key: 'v',
    label: 'Ram (punch) speed',
    symbol: 'v_{\\text{ram}}',
    unit: 'mm/s',
    group: 'Press, Speed & Limits',
    kind: 'number',
    min: 0.01,
    max: 20000,
    default: 10,
  },
  {
    key: 'butt',
    label: 'Butt (discard) left in container',
    symbol: 'l_{\\text{butt}}',
    unit: 'mm',
    group: 'Press, Speed & Limits',
    kind: 'number',
    min: 0,
    max: 9999,
    default: 0,
    help: 'Only l₀ − l_butt is extruded (impact: base thickness left under the punch).',
  },
  {
    key: 'vExitMax',
    label: 'Max product exit speed (0 = no limit)',
    symbol: 'v_{\\text{exit,max}}',
    unit: 'mm/s',
    group: 'Press, Speed & Limits',
    kind: 'number',
    min: 0,
    max: 1e6,
    default: 0,
    help: 'E.g. to avoid surface cracking. Gives the largest allowed ram speed v_ram = v_exit,max / R.',
  },
  {
    key: 'pressCap',
    label: 'Press capacity (0 = not checked)',
    symbol: 'F_{\\text{cap}}',
    unit: 'MN',
    group: 'Press, Speed & Limits',
    kind: 'number',
    min: 0,
    max: 500,
    default: 0,
    help: 'Checks the press and solves for the largest ratio R and the smallest product it can make.',
  },
];

function materialProps(v: Values): MaterialPropKey[] {
  return isCold(v) ? ['K', 'n'] : [];
}

const MODEL_NAME: Record<Model, string> = {
  ideal: 'Case 1 · ideal',
  slab: 'Case 2 · slab (die friction)',
  empirical: 'Case 3 · empirical',
  efficiency: 'work split (redundant + friction)',
};

function pressureStep(p: ExtrusionParams, R: number, model: Model): string {
  const d = pressureFor(model, p, R);
  switch (model) {
    case 'slab': {
      if (!(p.mu > 1e-9)) return `\\mu = 0 \\implies p = \\bar{Y}\\ln R = ${texQ(d.p, 'MPa')}`;
      const tanA = Math.tan(p.alpha * DEG);
      const B = p.mu / tanA;
      return (
        `p = \\bar{Y}\\left(1 + \\frac{\\tan\\alpha}{\\mu}\\right)\\left[R^{\\mu\\cot\\alpha} - 1\\right]\\\\` +
        `\\frac{\\tan\\alpha}{\\mu} = \\frac{\\tan ${texNum(p.alpha)}^\\circ}{${texNum(p.mu)}} = ${texNum(tanA / p.mu)}, \\qquad \\mu\\cot\\alpha = ${texNum(B)}\\\\` +
        `p = ${texNum(d.Ybar)}\\,(1 + ${texNum(tanA / p.mu)})\\left[${texNum(R)}^{${texNum(B)}} - 1\\right] = ${texQ(d.p, 'MPa')}`
      );
    }
    case 'empirical':
      return `p = \\bar{Y}(a + b\\ln R) = ${texNum(d.Ybar)}\\,(${texNum(p.a)} + ${texNum(p.b)}\\times ${texNum(d.eps)}) = ${texQ(d.p, 'MPa')}`;
    case 'efficiency':
      return (
        `w_{\\text{total}} = \\frac{w_{\\text{ideal}}(1 + w_r)}{1 - w_f} \\implies p = \\frac{p_{\\text{ideal}}(1 + ${texNum(p.redundant / 100)})}{1 - ${texNum(p.friction / 100)}}` +
        ` = \\frac{${texNum(d.pIdeal)}\\times ${texNum(1 + p.redundant / 100)}}{${texNum(1 - p.friction / 100)}} = ${texQ(d.p, 'MPa')}`
      );
    default:
      return `p = \\bar{Y}\\ln R = ${texNum(d.Ybar)}\\times ${texNum(d.eps)} = ${texQ(d.p, 'MPa')}`;
  }
}

function compute(v: Values, m: Material): ComputeResult {
  const p = readParams(v, m);
  const geo = geometryErrors(p);
  if (geo.length) return { ok: false, outputs: [], steps: [], warnings: geo.map((message) => ({ level: 'error', message })) };
  if (p.temp === 'cold' && p.model === 'efficiency' && p.friction >= 100) {
    return { ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message: 'Friction work must be less than 100 % of the total work.' }] };
  }
  const sol = solve(p);
  if (!(sol.A0 > 0) || !(sol.Af > 0)) {
    return { ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message: 'Billet and product cross-sectional areas must be positive.' }] };
  }
  if (sol.R <= 1) {
    return {
      ok: false,
      outputs: [],
      steps: [],
      warnings: [
        {
          level: 'error',
          message: `Total product area A_f = ${fmt(sol.Af, 4)} mm² must be smaller than the billet area A₀ = ${fmt(sol.A0, 4)} mm² (R = A₀/A_f > 1).`,
        },
      ],
    };
  }

  const warnings: Warning[] = [];
  const steps: Step[] = [];
  const cold = p.temp === 'cold';

  // 1. Areas
  let areaTex: string;
  if (p.type === 'tube') {
    areaTex =
      `A_0 = \\frac{\\pi(D_0^2 - D_m^2)}{4} = \\frac{\\pi(${texNum(p.D0)}^2 - ${texNum(p.Dm)}^2)}{4} = ${texQ(sol.A0, 'mm^2')}\\\\` +
      `A_f = \\frac{\\pi(D_f^2 - D_m^2)}{4} = \\frac{\\pi(${texNum(p.Df)}^2 - ${texNum(p.Dm)}^2)}{4} = ${texQ(sol.Af, 'mm^2')}`;
  } else if (p.type === 'impact') {
    areaTex =
      `A_0 = \\frac{\\pi D_0^2}{4} = ${texQ(sol.A0, 'mm^2')}, \\qquad A_{\\text{punch}} = \\frac{\\pi D_p^2}{4} = ${texQ(sol.Aload, 'mm^2')}\\\\` +
      `A_f = A_0 - A_{\\text{punch}} = \\frac{\\pi(D_0^2 - D_p^2)}{4} = ${texQ(sol.Af, 'mm^2')} \\; (\\text{wall } t = ${texQ((p.D0 - p.Dp) / 2, 'mm')})`;
  } else {
    const af1 =
      p.shape === 'round'
        ? `\\frac{\\pi D_f^2}{4} = \\frac{\\pi(${texNum(p.Df)})^2}{4} = `
        : p.shape === 'square'
          ? `a^2 = ${texNum(p.sa)}^2 = `
          : p.shape === 'rect'
            ? `a b = ${texNum(p.sa)}\\times ${texNum(p.sb)} = `
            : '';
    areaTex =
      `A_0 = \\frac{\\pi D_0^2}{4} = \\frac{\\pi(${texNum(p.D0)})^2}{4} = ${texQ(sol.A0, 'mm^2')}\\\\` +
      `A_{f,1} = ${af1}${texQ(sol.AfSingle, 'mm^2')}` +
      (p.holes > 1 ? `, \\qquad A_f = n_{\\text{ports}} A_{f,1} = ${p.holes}\\times ${texNum(sol.AfSingle)} = ${texQ(sol.Af, 'mm^2')}` : '');
  }
  steps.push({
    title: '1. Cross-sectional areas, extrusion ratio & true strain',
    tex:
      `${areaTex}\\\\` +
      `R = \\frac{A_0}{A_f} = \\frac{${texNum(sol.A0)}}{${texNum(sol.Af)}} = ${texNum(sol.R)}, \\qquad \\varepsilon = \\ln R = ${texNum(sol.eps)}`,
  });

  // 2–3. Pressure
  if (!cold) {
    steps.push({
      title: '2. Hot extrusion pressure',
      tex: `p = K_e\\ln R = ${texNum(p.k)}\\times ${texNum(sol.eps)} = ${texQ(sol.p, 'MPa')}`,
      note: 'K_e already contains friction and redundant work, so no K, n or μ is needed.',
    });
  } else {
    steps.push({
      title: '2. Average flow stress (strain-hardening material)',
      tex: `\\bar{Y} = \\frac{K\\varepsilon^n}{n + 1} = \\frac{${texNum(p.K)}\\times ${texNum(sol.eps)}^{${texNum(p.n)}}}{${texNum(p.n)} + 1} = ${texQ(sol.Ybar, 'MPa')}`,
    });
    steps.push({
      title: `3. Die pressure — ${MODEL_NAME[p.model]}`,
      tex: pressureStep(p, sol.R, p.model),
    });
    if (sol.useContainer) {
      steps.push({
        title: '3b. Billet–container friction (start of stroke)',
        tex:
          (p.type === 'tube'
            ? `\\Delta p = \\bar{Y}\\frac{\\pi D_0 l_0}{2 A_0} = ${texNum(sol.Ybar)}\\times\\frac{\\pi\\times ${texNum(p.D0)}\\times ${texNum(p.L0)}}{2\\times ${texNum(sol.A0)}} = ${texQ(sol.pContainer0, 'MPa')}\\\\`
            : `\\Delta p = \\bar{Y}\\frac{2 l_0}{D_0} = ${texNum(sol.Ybar)}\\times\\frac{2\\times ${texNum(p.L0)}}{${texNum(p.D0)}} = ${texQ(sol.pContainer0, 'MPa')}\\\\`) +
          `p_{\\max} = p + \\Delta p = ${texNum(sol.p)} + ${texNum(sol.pContainer0)} = ${texQ(sol.pMax, 'MPa')}`,
        note: `${p.type === 'tube' ? 'The billet is a ring: its smaller section carries the same wall friction as a solid billet. ' : ''}Δp falls linearly to zero as the billet is pushed out.`,
      });
      if (p.model === 'empirical') {
        warnings.push({
          level: 'info',
          message: 'The empirical formula p = Ȳ(a + b ln R) already contains container friction; adding Δp counts it twice.',
        });
      }
    }
  }

  // 4. Force & power
  const Fscaled = scaleForce(sol.Fmax);
  const Pscaled = scalePower(sol.P);
  const Wscaled = scaleEnergy(sol.work);
  const loadSym = p.type === 'impact' ? 'A_{\\text{punch}}' : 'A_0';
  steps.push({
    title: `${cold ? 4 : 3}. Ram force & power`,
    tex:
      `F = p_{\\max} ${loadSym} = ${texQ(sol.pMax, 'MPa')}\\times ${texQ(sol.Aload, 'mm^2')} = ${texScaled(Fscaled)}\\\\` +
      `P = F v_{\\text{ram}} = ${texNum(sol.Fmax)}\\,\\text{N}\\times ${texNum(p.v / 1000)}\\,\\text{m/s} = ${texScaled(Pscaled)}`,
    note: p.type === 'impact' ? 'Backward extrusion: the pressure acts on the punch face, so the force uses the punch area.' : undefined,
  });

  // 5. Kinematics
  steps.push({
    title: `${cold ? 5 : 4}. Product length, exit speed & stroke time (volume constancy)`,
    tex:
      (p.type === 'impact'
        ? `\\frac{v_{\\text{wall}}}{v_{\\text{punch}}} = \\frac{A_{\\text{punch}}}{A_f} = ${texNum(sol.Rkin)}, \\qquad h_{\\text{wall}} = \\frac{A_0}{A_f}(l_0 - l_{\\text{butt}}) = ${texNum(sol.R)}\\times ${texQ(sol.stroke, 'mm')} = ${texQ(sol.lf, 'mm')}\\\\` +
          `\\text{can height} = l_{\\text{butt}} + h_{\\text{wall}} = ${texQ(p.butt + sol.lf, 'mm')}\\\\`
        : `l_f = R\\,(l_0 - l_{\\text{butt}}) = ${texNum(sol.R)}\\times ${texQ(sol.stroke, 'mm')} = ${texQ(sol.lf / 1000, 'm')}${p.holes > 1 ? '\\text{ per port}' : ''}\\\\`) +
      `v_{\\text{exit}} = ${p.type === 'impact' ? texNum(sol.Rkin) : 'R'}\\,v_{\\text{ram}} = ${texQ(sol.vExit, 'mm/s')}, \\qquad ` +
      `t = \\frac{l_0 - l_{\\text{butt}}}{v_{\\text{ram}}} = ${texQ(sol.t, 's')}`,
  });

  // Comparison of formulations (cold)
  if (cold) {
    const rows = (['ideal', 'slab', 'empirical', 'efficiency'] as Model[]).map((mdl) => {
      const d = pressureFor(mdl, p, sol.R);
      const F = scaleForce((d.p + sol.pContainer0) * sol.Aload);
      return `\\text{${MODEL_NAME[mdl].replace(/·/g, '-')}}: \\; p${sol.useContainer ? ' + \\Delta p' : ''} = ${texQ(d.p + sol.pContainer0, 'MPa')}, \\; F = ${texScaled(F)}`;
    });
    steps.push({
      title: 'Comparison of the cold-extrusion formulations',
      tex: rows.join('\\\\'),
      note: `Slab uses μ = ${p.mu}, α = ${p.alpha}°; empirical uses a = ${p.a}, b = ${p.b}; work split uses ${p.redundant}% / ${p.friction}%. The ideal value is a lower bound; presses are sized with the practical (empirical) value.`,
    });
  }

  // Checks
  if (p.type === 'impact' && p.butt <= 0) {
    warnings.push({ level: 'info', message: 'l_butt = 0 leaves no base: the punch would pierce the slug and make a tube. Set l_butt to the can-bottom thickness.' });
  }
  const rMaxTyp = typicalMaxRatio(p.group);
  if (sol.R > rMaxTyp) {
    warnings.push({
      level: 'warn',
      message: `R = ${fmt(sol.R, 3)} exceeds the usual practical limit (≈ ${rMaxTyp}) for ${m.group.toLowerCase()} (Al ≈ 400, steel ≈ 40, hard steel < 20).`,
    });
  }
  if (p.alpha > 20 && sol.R < 2.5 && p.type !== 'impact') {
    warnings.push({
      level: 'warn',
      message: `Chevron / centerburst risk: large die half-angle (α = ${p.alpha}°) combined with low reduction (R = ${fmt(sol.R, 3)}) promotes central tensile hydrostatic stress and internal arrowhead cracking.`,
    });
  }

  const outputs: OutputValue[] = [
    { key: 'R', label: 'Extrusion ratio', symbol: 'R', value: sol.R, primary: true },
    { key: 'eps', label: 'True strain', symbol: '\\varepsilon', value: sol.eps },
    ...(cold
      ? [
          { key: 'Ybar', label: 'Average flow stress', symbol: '\\bar{Y}', value: sol.Ybar, unit: 'MPa' },
          { key: 'pIdeal', label: 'Ideal pressure', symbol: 'p_{\\text{ideal}}', value: sol.pIdeal, unit: 'MPa' },
        ]
      : []),
    { key: 'p', label: 'Extrusion pressure (max)', symbol: sol.useContainer ? 'p_{\\max}' : 'p', value: sol.pMax, unit: 'MPa', primary: true },
    { key: 'F', label: 'Ram force', symbol: 'F', value: Fscaled.value, unit: Fscaled.unit, primary: true },
    { key: 'P', label: 'Ram power', symbol: 'P', value: Pscaled.value, unit: Pscaled.unit, primary: true },
    { key: 'vExit', label: 'Product exit speed', symbol: 'v_{\\text{exit}}', value: sol.vExit, unit: 'mm/s' },
    {
      key: 'lf',
      label: p.type === 'impact' ? 'Can wall height (above the base)' : p.holes > 1 ? 'Product length (per port)' : 'Product length',
      symbol: p.type === 'impact' ? 'h_{\\text{wall}}' : 'l_f',
      value: p.type === 'impact' ? sol.lf : sol.lf / 1000,
      unit: p.type === 'impact' ? 'mm' : 'm',
    },
    { key: 't', label: 'Stroke time', symbol: 't', value: sol.t, unit: 's' },
    { key: 'W', label: 'Work per billet', symbol: 'W', value: Wscaled.value, unit: Wscaled.unit },
  ];

  if (p.vExitMax > 0) {
    const vRamMax = p.vExitMax / sol.Rkin;
    outputs.push({ key: 'vRamMax', label: 'Max ram speed (exit-speed limit)', symbol: 'v_{\\text{ram,max}}', value: vRamMax, unit: 'mm/s' });
    steps.push({
      title: 'Exit-speed limit',
      tex: `v_{\\text{ram,max}} = \\frac{v_{\\text{exit,max}}}{${p.type === 'impact' ? texNum(sol.Rkin) : 'R'}} = \\frac{${texNum(p.vExitMax)}}{${texNum(sol.Rkin)}} = ${texQ(vRamMax, 'mm/s')}, \\qquad t_{\\min} = ${texQ(sol.stroke / vRamMax, 's')}`,
    });
    if (p.v > vRamMax * (1 + 1e-9)) {
      warnings.push({
        level: 'warn',
        message: `Exit speed ${fmt(sol.vExit, 4)} mm/s exceeds the limit ${fmt(p.vExitMax, 4)} mm/s: reduce the ram speed to ≤ ${fmt(vRamMax, 4)} mm/s.`,
      });
    }
  }

  if (p.pressCap > 0) {
    const capN = p.pressCap * 1e6;
    const maxR = maxRatioForPress(p, capN);
    const maxD0 = maxBilletDiameterForPress(p, capN);
    const smallest = minProductForPress(p, maxR);
    outputs.push({ key: 'util', label: 'Press utilization', symbol: 'F/F_{\\text{cap}}', value: (sol.Fmax / capN) * 100, unit: '%' });
    if (Number.isFinite(maxR)) outputs.push({ key: 'Rmax', label: 'Max ratio on this press', symbol: 'R_{\\max}', value: maxR });
    if (!cold && Number.isFinite(maxR)) {
      steps.push({
        title: 'Press capacity: largest extrusion ratio',
        // in impact extrusion the punch face grows with the ratio, so the force is no longer proportional to ln R
        tex:
          p.type === 'impact'
            ? `F_{\\text{cap}} = K_e\\ln R_{\\max}\\,A_0\\left(1 - \\frac{1}{R_{\\max}}\\right) = ${texQ(p.pressCap, 'MN')} \\implies R_{\\max} = ${texNum(maxR)}`
            : `\\ln R_{\\max} = \\frac{F_{\\text{cap}}}{A_0 K_e} = \\frac{${texNum(capN)}}{${texNum(sol.A0)}\\times ${texNum(p.k)}} = ${texNum(Math.log(maxR))} \\implies R_{\\max} = ${texNum(maxR)}`,
        note: [p.type === 'impact' ? 'The punch face is A₀ − A_f = A₀(1 − 1/R). Solved numerically.' : '', smallest ? `Same billet → ${smallest}.` : ''].filter(Boolean).join(' ') || undefined,
      });
    } else if (Number.isFinite(maxR)) {
      steps.push({
        title: 'Press capacity: largest extrusion ratio',
        tex: `F(R_{\\max}) = F_{\\text{cap}} = ${texQ(p.pressCap, 'MN')} \\implies R_{\\max} = ${texNum(maxR)}`,
        note: `Solved numerically with the selected formulation. ${smallest ? `Same billet → ${smallest}.` : ''}`,
      });
    }
    if (sol.Fmax > capN) {
      warnings.push({
        level: 'warn',
        message:
          `Required force ${fmtScaled(Fscaled)} exceeds the press capacity ${fmt(p.pressCap, 3)} MN. ` +
          (Number.isFinite(maxR) ? `This press reaches at most R = ${fmt(maxR, 3)}${smallest ? ` (${smallest})` : ''}. ` : '') +
          (Number.isFinite(maxD0) ? `Or use a billet with D₀ ≤ ${fmt(maxD0, 3)} mm. ` : '') +
          'Other remedies: a multi-hole die, indirect/hydrostatic extrusion, better lubrication or a higher billet temperature.',
      });
    } else {
      warnings.push({
        level: 'info',
        message: `Press OK: ${fmtScaled(Fscaled)} ≤ ${fmt(p.pressCap, 3)} MN (${fmt((sol.Fmax / capN) * 100, 3)} % of capacity${Number.isFinite(maxR) ? `; max R on this press ≈ ${fmt(maxR, 3)}` : ''}).`,
      });
    }
  }

  return { ok: true, outputs, steps, warnings };
}

function charts(v: Values, m: Material): ChartSpec[] {
  const p = readParams(v, m);
  if (geometryErrors(p).length) return [];
  const sol = solve(p);
  if (!(sol.R > 1)) return [];
  const cold = p.temp === 'cold';

  const xs = linspace(0, sol.stroke, 80);
  const series: ChartSpec['series'] = [];
  if (cold && (p.type === 'direct' || p.type === 'lateral' || p.type === 'tube')) {
    const solDir = solve({ ...p, container: 'on' });
    const solNo = solve({ ...p, container: 'off' });
    series.push({ label: 'With container friction (direct)', points: xs.map((x) => [x, forceAt(solDir, x / (sol.stroke || 1)) / 1e6]) });
    series.push({ label: 'No container friction (indirect / hydrostatic)', points: xs.map((x) => [x, forceAt(solNo, x / (sol.stroke || 1)) / 1e6]), dashed: true });
  } else {
    series.push({ label: 'Ram force', points: xs.map((x) => [x, forceAt(sol, x / (sol.stroke || 1)) / 1e6]) });
  }

  const rMax = Math.max(20, Math.min(1000, sol.R * 2.2));
  const rs = linspace(1.05, rMax, 80);
  const pSeries: ChartSpec['series'] = [];
  if (cold) {
    const models: Model[] = ['ideal', 'slab', 'empirical'];
    if (!models.includes(p.model)) models.push(p.model);
    for (const mdl of models) {
      pSeries.push({
        label: MODEL_NAME[mdl],
        points: rs.map((r) => [r, pressureFor(mdl, p, r).p]),
        dashed: mdl !== p.model,
      });
    }
    // Put the selected model first so the cursor/marker follow it.
    pSeries.sort((a, b) => (a.dashed === b.dashed ? 0 : a.dashed ? 1 : -1));
  } else {
    pSeries.push({ label: 'Hot: p = K_e ln R', points: rs.map((r) => [r, p.k * Math.log(r)]) });
  }

  const alphas = linspace(5, 65, 50);
  const optCharts: ChartSpec[] = cold
    ? [
        {
          id: 'ext-opt-angle',
          title: 'Optimum Die Half-Angle α (Ideal + Friction + Redundant)',
          xLabel: 'Die half-angle α (°)',
          yLabel: 'Relative pressure components (MPa)',
          series: [
            {
              label: 'Total (ideal + friction + redundant)',
              points: alphas.map((al) => {
                const ar = al * DEG;
                const fric = p.mu > 1e-6 ? pressureFor('slab', { ...p, alpha: al }, sol.R).p - sol.pIdeal : 0;
                const red = sol.pIdeal * (0.15 * (ar / Math.max(0.1, Math.log(sol.R))));
                return [al, sol.pIdeal + fric + red];
              }),
            },
            { label: 'Ideal work (constant)', points: alphas.map((al) => [al, sol.pIdeal]), dashed: true },
            {
              label: 'Friction work (decreases with α)',
              points: alphas.map((al) => [al, p.mu > 1e-6 ? pressureFor('slab', { ...p, alpha: al }, sol.R).p - sol.pIdeal : 0]),
              dashed: true,
            },
            {
              label: 'Redundant work (increases with α)',
              points: alphas.map((al) => [al, sol.pIdeal * (0.15 * ((al * DEG) / Math.max(0.1, Math.log(sol.R))))]),
              dashed: true,
            },
          ],
        },
      ]
    : [];

  return [
    {
      id: 'ext-force-stroke',
      title: 'Ram Force vs. Ram Travel',
      xLabel: 'Ram travel x (mm)',
      yLabel: 'Force F (MN)',
      series,
      cursor: (prog) => prog * sol.stroke,
    },
    {
      id: 'ext-pressure-ratio',
      title: 'Die Pressure vs. Extrusion Ratio R',
      xLabel: 'Extrusion ratio R = A₀ / A_f',
      yLabel: 'Pressure p (MPa)',
      series: pSeries,
      marker: [sol.R, sol.p],
    },
    ...optCharts,
  ];
}

export const extrusionModule: ProcessModule = {
  id: 'extrusion',
  name: 'Extrusion (Direct, Indirect, Hydrostatic, Lateral, Impact & Tube)',
  category: 'bulk',
  chapter: 'Bulk Deformation',
  summary:
    'Extrusion ratio R = A₀/A_f, true strain ε = ln R and average flow stress Ȳ = Kεⁿ/(n+1); die pressure by the ideal (Case 1), slab-method ' +
    '(Case 2) and empirical (Case 3) formulas or by a redundant/friction work split; hot extrusion with p = K_e ln R; ram force F = p·A₀, power ' +
    'P = F·v, product length l_f = R·l₀ and exit speed v_exit = R·v_ram. Multi-hole dies, tube extrusion over a mandrel, impact (backward can) ' +
    'extrusion, butt length, exit-speed limits and press-capacity checks (largest R / smallest product) are included.',
  inputs,
  materialProps,
  defaultMaterial: 'al1100o',
  starts: {
    // the billet slides along the container wall
    direct: { values: { container: 'on' } },
    lateral: { values: { container: 'on' } },
    hydrostatic: { values: { mu: 0.03 } }, // the fluid also lubricates the die
    impact: { values: { model: 'empirical', D0: 60, L0: 15, Dp: 54, butt: 3, v: 100 } },
    tube: { values: { container: 'on', D0: 60, Dm: 20, Df: 30 } },
  },
  compute,
  duration: (v, m) => solve(readParams(v, m)).t,
  charts,
  frame: (v, m, progress) => {
    const p = readParams(v, m);
    return extrusionProbe(p, solve(p), progress);
  },
  solid: (v, m, progress, opts) => {
    const p = readParams(v, m);
    const sol = solve(p);
    return extrusionSolid(p, sol, p.temp === 'hot', progress, opts);
  },
  View: ExtrusionView,
};
