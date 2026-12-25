/**
 * Pure declarative 3D solid scene for all six extrusion variants (no React, no WebGL).
 * All coordinates are physical millimetres; `clipBox` frames the die deformation zone while
 * the underlying work-material meshes preserve exact volume constancy across 0..1 progress.
 */
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { DEG, clamp, lerp } from '../../core/numeric';
import {
  cylinderSolid,
  extrudePolygon,
  revolveProfile,
  translateMesh,
  tubeSolid,
  type ProfilePt,
  type SolidLabel,
  type SolidOptions,
  type SolidPart,
  type SolidRole,
  type SolidScene,
  type SolidVector,
  type TriangleMesh,
} from '../../core/solid3d';
import { extrusionScale } from './draw';
import { forceAt, type ExtrusionParams, type ExtrusionSolution } from './physics';

/** Builds a prism along +X `[x0, x1]` with rectangular cross-section `wy × wz` centered at `(yc, zc)`. */
function barAlongX(
  x0: number,
  x1: number,
  wy: number,
  wz: number,
  yc: number,
  zc: number,
  strainVal: number,
  strainMax?: number,
): TriangleMesh {
  if (x1 - x0 <= 1e-5) {
    return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
  }
  const hy = wy * 0.5;
  return extrudePolygon(
    [
      { x: x0, y: yc - hy },
      { x: x1, y: yc - hy },
      { x: x1, y: yc + hy },
      { x: x0, y: yc + hy },
    ],
    {
      z0: zc - wz * 0.5,
      z1: zc + wz * 0.5,
      strainAt: () => strainVal,
      strainMax,
    },
  );
}

function makeStrandsAlongX(
  p: ExtrusionParams,
  sol: ExtrusionSolution,
  xStart: number,
  len: number,
  rPitch: number,
  yOffset: number,
  workRole: SolidRole,
  cutawaySingle: boolean,
  eMax?: number,
): SolidPart[] {
  if (len <= 1e-4) return [];
  const n = p.type === 'tube' ? 1 : p.holes;
  const rRound =
    p.shape === 'round' || p.type === 'tube'
      ? p.Df * 0.5
      : Math.sqrt(sol.AfSingle / Math.PI);
  const out: SolidPart[] = [];

  for (let i = 0; i < n; i++) {
    const phi = n === 1 ? 0 : (i * Math.PI * 2) / n - Math.PI * 0.5;
    const yc = yOffset + (n === 1 ? 0 : rPitch * Math.cos(phi));
    const zc = n === 1 ? 0 : rPitch * Math.sin(phi);
    let mesh: TriangleMesh;
    if (p.shape === 'square' || p.shape === 'rect') {
      const wy = p.sa;
      const wz = p.shape === 'rect' ? p.sb : p.sa;
      mesh = barAlongX(xStart, xStart + len, wy, wz, yc, zc, sol.eps, eMax);
    } else {
      const cyl = cylinderSolid({
        x0: xStart,
        x1: xStart + len,
        r: rRound,
        axis: 'x',
        cutaway: n === 1 && cutawaySingle,
        segments: 52,
        strain0: sol.eps,
        strain1: sol.eps,
        strainMax: eMax,
      });
      mesh = yc !== 0 || zc !== 0 ? translateMesh(cyl, 0, yc, zc) : cyl;
    }
    out.push({
      id: `strand-${i}`,
      role: workRole,
      mesh,
      conserving: true,
    });
  }
  return out;
}

export function extrusionSolid(
  p: ExtrusionParams,
  sol: ExtrusionSolution,
  hot: boolean,
  progress: number,
  opts: SolidOptions,
): SolidScene {
  const eMax = extrusionScale(sol);
  const strainMax = opts.strain ? eMax : undefined;
  const workRole: SolidRole = hot && !opts.strain ? 'hot' : 'work';
  const Fnow = forceAt(sol, progress);
  const travel = clamp(progress, 0, 1) * sol.stroke;

  const hud: [string, string][] = [
    ['Extrusion ratio R', fmt(sol.R, 3)],
    ['Product length', `${fmt(sol.lf * progress, 3)} of ${fmt(sol.lf, 4)} mm`],
    ['Exit speed', `${fmt(sol.vExit, 4)} mm/s (ram ${fmt(p.v, 3)} mm/s)`],
    ['Ram force now', fmtScaled(scaleForce(Fnow))],
  ];
  const stages: [string, number][] = [
    ['Start', 0.04],
    [p.butt > 0 ? `Steady extrusion, butt ${fmt(p.butt, 3)} mm left` : 'Steady extrusion', 1],
  ];
  const strainNote = `Homogeneous strain ε = ln R = ${fmt(sol.eps, 3)}`;

  // ───────────────────────────── 1. Impact (backward can) extrusion ─────────────────────────────
  if (p.type === 'impact') {
    const r0 = p.D0 * 0.5;
    const rP = p.Dp * 0.5;
    const tWall = r0 - rP;
    const baseH = Math.max(0.2, p.L0 - travel);
    const wallRise = sol.R * travel;
    const yWallTop = baseH + wallRise;
    const dieWall = Math.max(8, r0 * 0.42);
    const dieFloor = Math.max(10, r0 * 0.45);
    // rigid tools: the cavity holds the slug, the punch is longer than the finished can is deep
    const dieTop = p.L0 + Math.max(4, r0 * 0.15);
    const baseEnd = Math.max(0.2, p.L0 - sol.stroke);
    const canDepth = sol.R * sol.stroke;
    const canTop = Math.max(p.L0, baseEnd + canDepth);
    const punchLen = canDepth + r0 * 1.6;

    const slugProfile: ProfilePt[] =
      wallRise > 1e-3
        ? [
            { x: 0, r: 0, strain: sol.eps * 0.3 },
            { x: baseH, r: 0, strain: sol.eps * 0.35 },
            { x: baseH, r: rP, strain: sol.eps * 0.65 },
            { x: yWallTop, r: rP, strain: sol.eps },
            { x: yWallTop, r: r0, strain: sol.eps },
            { x: 0, r: r0, strain: sol.eps * 0.3 },
          ]
        : [
            { x: 0, r: 0, strain: 0 },
            { x: baseH, r: 0, strain: 0 },
            { x: baseH, r: r0, strain: 0 },
            { x: 0, r: r0, strain: 0 },
          ];

    const dieProfile: ProfilePt[] = [
      { x: -dieFloor, r: 0 },
      { x: 0, r: 0 },
      { x: 0, r: r0 },
      { x: dieTop, r: r0 },
      { x: dieTop, r: r0 + dieWall },
      { x: -dieFloor, r: r0 + dieWall },
    ];

    const parts: SolidPart[] = [
      {
        id: 'can-workpiece',
        role: workRole,
        mesh: revolveProfile(slugProfile, { axis: 'y', cutaway: opts.cutaway, strainMax }),
        conserving: true,
      },
      {
        id: 'impact-die',
        role: 'die',
        mesh: revolveProfile(dieProfile, { axis: 'y', cutaway: opts.cutaway }),
      },
      {
        id: 'impact-punch',
        role: 'tool',
        mesh: cylinderSolid({
          x0: baseH,
          x1: baseH + punchLen,
          r: rP * 0.995,
          axis: 'y',
          cutaway: false,
          segments: 48,
        }),
      },
    ];

    // the punch leaves the picture above the finished can; the force acts on its axis just above that
    const yClipMax = canTop + r0 * 0.6;
    const arrow = Math.max(r0 * 1.1, (yClipMax + dieFloor) * 0.12);
    const yArrow = Math.min(baseH + punchLen, yClipMax);
    const vectors: SolidVector[] = [
      {
        from: { x: 0, y: yArrow + arrow, z: 0 },
        to: { x: 0, y: yArrow + 1, z: 0 },
        kind: 'force',
        label: `F = ${fmtScaled(scaleForce(Fnow))}`,
      },
      ...(progress > 0.04
        ? [
            {
              from: { x: -(r0 + dieWall * 1.5), y: dieTop, z: 0 },
              to: { x: -(r0 + dieWall * 1.5), y: dieTop + arrow, z: 0 },
              kind: 'velocity' as const,
              label: `v_wall = ${fmt(sol.vExit, 3)} mm/s`,
            },
          ]
        : []),
    ];

    const labels: SolidLabel[] = [
      { at: { x: rP * 0.6, y: lerp(yWallTop, yArrow, 0.5), z: rP * 0.8 }, text: `Punch Ø${fmt(p.Dp, 3)} mm`, tone: 'part' },
      { at: { x: r0 + dieWall * 0.5, y: dieTop * 0.35, z: 0 }, text: `Die Ø${fmt(p.D0, 3)} mm`, tone: 'part' },
    ];

    return {
      parts,
      vectors,
      labels,
      hud: [
        hud[0],
        ['Wall height', `${fmt(wallRise, 4)} mm`],
        ['Wall thickness', `${fmt(tWall, 3)} mm = (D₀ − D_p)/2`],
        hud[3],
      ],
      stages,
      view: opts.cutaway ? '3D cutaway, impact (backward) extrusion' : '3D view, impact (backward) extrusion',
      scale: 'To scale',
      strainMax: eMax,
      strainNote,
      clipBox: {
        min: { x: -(r0 + dieWall * 1.05), y: -dieFloor * 1.05, z: -(r0 + dieWall * 1.05) },
        max: { x: r0 + dieWall * 1.05, y: yClipMax, z: r0 + dieWall * 1.05 },
      },
    };
  }

  // ───────────────────────────── 2. Lateral (side) extrusion ─────────────────────────────
  if (p.type === 'lateral') {
    const r0 = p.D0 * 0.5;
    const remH = Math.max(0.2, p.L0 - travel);
    const wall = Math.max(8, r0 * 0.42);
    const dieLand = wall;
    const lfNow = sol.R * travel;
    const rPitch = p.holes === 1 ? 0 : Math.min(r0 * 0.45, p.L0 * 0.18);
    const rPort = p.shape === 'round' ? p.Df * 0.5 : Math.sqrt(sol.AfSingle / Math.PI);
    const yOrifice = Math.max(rPort + rPitch + 4, Math.min(p.L0 * 0.25, r0 * 0.7));
    const ramH = Math.max(r0 * 1.4, p.L0 * 0.55);

    const parts: SolidPart[] = [
      {
        id: 'lateral-billet',
        role: workRole,
        mesh: cylinderSolid({
          x0: 0,
          x1: remH,
          r: r0,
          axis: 'y',
          cutaway: false,
          segments: 52,
          strain0: 0,
          strain1: 0,
          strainMax,
        }),
        conserving: true,
      },
      // Die land plug + extruded side strands
      ...makeStrandsAlongX(p, sol, r0 * 0.85, dieLand + lfNow, rPitch, yOrifice, workRole, false, strainMax).map(
        (sp, i) => ({
          ...sp,
          // Only `lfNow` contributes to net stroke conservation; plug inside die land is constant
          id: `lat-strand-${i}`,
        }),
      ),
      {
        id: 'lateral-container',
        role: 'die',
        mesh: tubeSolid({
          x0: 0,
          x1: p.L0 + wall * 0.6,
          rInner: r0,
          rOuter: r0 + wall,
          axis: 'y',
          cutaway: opts.cutaway,
          segments: 48,
        }),
        opacity: opts.cutaway ? 1 : 0.45,
      },
      {
        id: 'lateral-floor',
        role: 'die2',
        mesh: cylinderSolid({
          x0: -wall * 0.7,
          x1: 0,
          r: r0 + wall,
          axis: 'y',
          cutaway: opts.cutaway,
          segments: 48,
        }),
      },
      {
        id: 'lateral-ram',
        role: 'ram',
        mesh: cylinderSolid({
          x0: remH,
          x1: remH + ramH,
          r: r0 * 0.98,
          axis: 'y',
          cutaway: false,
          segments: 44,
        }),
      },
    ];

    const xClipMax = r0 + dieLand + Math.max(r0 * 3.2, p.L0 * 1.15);
    return {
      parts,
      vectors: [
        {
          from: { x: 0, y: remH + ramH + r0 * 0.9, z: 0 },
          to: { x: 0, y: remH + ramH + r0 * 0.12, z: 0 },
          kind: 'force',
          label: `F = ${fmtScaled(scaleForce(Fnow))}`,
        },
        {
          from: { x: r0 + dieLand + r0 * 0.5, y: yOrifice + rPort + rPitch + r0 * 0.35, z: 0 },
          to: { x: r0 + dieLand + r0 * 1.6, y: yOrifice + rPort + rPitch + r0 * 0.35, z: 0 },
          kind: 'velocity',
          label: `v_exit = ${fmt(sol.vExit, 3)} mm/s`,
        },
      ],
      labels: [
        { at: { x: r0 * 0.4, y: remH * 0.6, z: r0 * 0.9 }, text: `Billet Ø${fmt(p.D0, 3)} mm`, tone: 'part' },
      ],
      hud: [
        hud[0],
        ['Extra work', 'redundant shear of the 90° turn raises p'],
        hud[2],
        hud[3],
      ],
      stages,
      view: opts.cutaway ? '3D cutaway, lateral extrusion' : '3D view, lateral extrusion',
      scale: 'To scale',
      strainMax: eMax,
      strainNote,
      clipBox: {
        min: { x: -(r0 + wall * 1.3), y: -wall, z: -(r0 + wall * 1.3) },
        max: { x: xClipMax, y: p.L0 + ramH + r0 * 1.1, z: r0 + wall * 1.3 },
      },
    };
  }

  // ─────────────── 3. Horizontal presses: direct, indirect, hydrostatic, tube ───────────────
  const r0 = p.D0 * 0.5;
  const rM = p.type === 'tube' ? p.Dm * 0.5 : 0;
  const hydro = p.type === 'hydrostatic';
  const indirect = p.type === 'indirect';
  const rC = hydro ? r0 * 1.2 : r0;
  const wall = Math.max(8, rC * 0.42);
  const rPort =
    p.type === 'tube' || p.shape === 'round'
      ? p.Df * 0.5
      : Math.sqrt(sol.AfSingle / Math.PI);

  const singleAxisym = p.holes === 1 && (p.type === 'tube' || p.shape === 'round' || p.shape === 'area');
  const tanA = Math.tan(clamp(p.alpha, 8, 89) * DEG);
  const taper = singleAxisym
    ? clamp((r0 - rPort) / tanA, Math.max(3, r0 * 0.15), r0 * 2.1)
    : 0;
  const dieLand = Math.max(5, r0 * 0.22);

  // Die shift: in indirect extrusion the die & hollow ram travel left (-travel) into the stationary billet
  const dieShift = indirect ? -travel : 0;
  const xConeStart = -taper + dieShift;
  const xDieExit = dieShift;
  const xBilletBack = indirect ? -(p.L0 + taper) : -(p.L0 + taper) + travel;
  const lfNow = sol.R * travel;
  const xProductFront = xDieExit + dieLand + lfNow;

  const parts: SolidPart[] = [];

  if (singleAxisym) {
    const workProfile: ProfilePt[] = [
      { x: xBilletBack, r: rM, strain: 0 },
      { x: xConeStart, r: rM, strain: 0 },
      { x: xDieExit, r: rM, strain: sol.eps },
      { x: xProductFront, r: rM, strain: sol.eps },
      { x: xProductFront, r: rPort, strain: sol.eps },
      { x: xDieExit, r: rPort, strain: sol.eps },
      { x: xConeStart, r: r0, strain: 0 },
      { x: xBilletBack, r: r0, strain: 0 },
    ];
    parts.push({
      id: 'workpiece',
      role: workRole,
      mesh: revolveProfile(workProfile, {
        axis: 'x',
        cutaway: opts.cutaway,
        segments: 56,
        strainMax,
      }),
      conserving: true,
    });
  } else {
    // Multi-hole or square/rectangular profile: billet cylinder + n extruded strands
    const cutBillet = p.holes === 1 && p.shape !== 'square' && p.shape !== 'rect' && opts.cutaway;
    parts.push({
      id: 'billet',
      role: workRole,
      mesh: cylinderSolid({
        x0: xBilletBack,
        x1: xDieExit,
        r: r0,
        axis: 'x',
        cutaway: cutBillet,
        segments: 52,
        strain0: 0,
        strain1: 0,
        strainMax,
      }),
      conserving: true,
    });
    const rPitch = p.holes === 1 ? 0 : r0 * 0.54;
    parts.push(
      ...makeStrandsAlongX(
        p,
        sol,
        xDieExit,
        dieLand + lfNow,
        rPitch,
        0,
        workRole,
        false,
        strainMax,
      ),
    );
  }

  // Container sleeve
  const xContLeft = -(p.L0 + taper + r0 * 0.75);
  const xContRight = indirect ? dieLand : dieLand;
  parts.push({
    id: 'container',
    role: 'die',
    mesh: tubeSolid({
      x0: xContLeft,
      x1: xContRight,
      rInner: rC,
      rOuter: rC + wall,
      axis: 'x',
      cutaway: opts.cutaway,
      segments: 52,
    }),
    opacity: opts.cutaway ? 1 : 0.35,
  });

  // Conical / flat die ring
  if (singleAxisym) {
    const rDieIn0 = hydro ? rC : r0;
    const xDieIn0 = hydro ? xConeStart - ((rC - r0) / Math.max(1e-4, r0 - rPort)) * taper : xConeStart;
    const dieProfile: ProfilePt[] = [
      { x: xDieIn0, r: rDieIn0 },
      { x: xDieExit, r: rPort },
      { x: xDieExit + dieLand, r: rPort },
      { x: xDieExit + dieLand, r: indirect ? rC * 0.99 : rC },
      { x: xDieIn0, r: indirect ? rC * 0.99 : rC },
    ];
    parts.push({
      id: 'die-insert',
      role: 'tool',
      mesh: revolveProfile(dieProfile, {
        axis: 'x',
        cutaway: opts.cutaway,
        segments: 52,
      }),
    });
  } else {
    // Flat multi-port / shaped die plate (cutaway so strands remain visible inside)
    parts.push({
      id: 'die-plate',
      role: 'tool',
      mesh: tubeSolid({
        x0: xDieExit,
        x1: xDieExit + dieLand,
        rInner: p.holes === 1 ? Math.max(p.sa, p.sb) * 0.52 : r0 * 0.82,
        rOuter: rC,
        axis: 'x',
        cutaway: opts.cutaway,
        segments: 48,
      }),
    });
  }

  // Variant-specific tooling: hydrostatic fluid + plunger, indirect closure + hollow ram, tube mandrel, or direct ram
  const ramLen = Math.max(r0 * 1.3, p.L0 * 0.38);
  let xForceArrowEnd = xBilletBack;

  if (indirect) {
    // Closed left end-wall of container + hollow ram pressing the die leftwards
    parts.push(
      {
        id: 'back-plug',
        role: 'die2',
        mesh: cylinderSolid({
          x0: xBilletBack - wall * 0.7,
          x1: xBilletBack,
          r: rC + wall,
          axis: 'x',
          cutaway: opts.cutaway,
          segments: 52,
        }),
      },
      {
        id: 'hollow-ram',
        role: 'ram',
        mesh: tubeSolid({
          x0: xDieExit + dieLand,
          x1: xDieExit + dieLand + p.L0 * 0.85,
          rInner: Math.max(rPort * 1.25, r0 * 0.42),
          rOuter: rC * 0.98,
          axis: 'x',
          cutaway: opts.cutaway,
          segments: 48,
        }),
      },
    );
  } else if (hydro) {
    const plungerRatio = (r0 * r0) / (rC * rC);
    const xFluidLeft = -(p.L0 + taper + r0 * 0.45) + travel * plungerRatio;
    xForceArrowEnd = xFluidLeft - ramLen;
    // Pressurized fluid sleeve around billet + behind billet back face
    const fluidProfile: ProfilePt[] = [
      { x: xFluidLeft, r: 0 },
      { x: xBilletBack, r: 0 },
      { x: xBilletBack, r: r0 },
      { x: xConeStart, r: r0 },
      { x: xConeStart, r: rC },
      { x: xFluidLeft, r: rC },
    ];
    parts.push(
      {
        id: 'hydro-fluid',
        role: 'fluid',
        mesh: revolveProfile(fluidProfile, { axis: 'x', cutaway: opts.cutaway, segments: 48 }),
        edges: false,
      },
      {
        id: 'hydro-plunger',
        role: 'ram',
        mesh: cylinderSolid({
          x0: xFluidLeft - ramLen,
          x1: xFluidLeft,
          r: rC * 0.99,
          axis: 'x',
          cutaway: false,
          segments: 48,
        }),
      },
    );
  } else {
    // Direct or tube extrusion ram
    xForceArrowEnd = xBilletBack - ramLen;
    parts.push({
      id: 'direct-ram',
      role: 'ram',
      mesh: tubeSolid({
        x0: xBilletBack - ramLen,
        x1: xBilletBack,
        rInner: rM > 0 ? rM * 1.04 : 0,
        rOuter: r0 * 0.99,
        axis: 'x',
        cutaway: p.type === 'tube' && opts.cutaway,
        segments: 48,
      }),
    });
  }

  if (p.type === 'tube') {
    parts.push({
      id: 'tube-mandrel',
      role: 'mandrel',
      mesh: cylinderSolid({
        x0: xBilletBack - ramLen * 1.25,
        x1: dieLand + Math.max(r0 * 2.2, p.L0 * 0.75),
        r: rM * 0.995,
        axis: 'x',
        cutaway: false,
        segments: 44,
      }),
    });
  }

  const xExitViewMax = dieLand + Math.max(r0 * 2.8, p.L0 * 0.95);
  const xViewMin = xContLeft - ramLen * 0.85;
  const arrowLen = Math.max(22, r0 * 1.15);

  const vectors: SolidVector[] = indirect
    ? [
        {
          from: { x: xDieExit + dieLand + p.L0 * 0.85 + arrowLen, y: 0, z: 0 },
          to: { x: xDieExit + dieLand + p.L0 * 0.85 + 2, y: 0, z: 0 },
          kind: 'force',
          label: `F = ${fmtScaled(scaleForce(Fnow))}`,
        },
        ...(progress > 0.03
          ? [
              {
                from: { x: Math.min(xProductFront, xExitViewMax) - arrowLen * 0.7, y: rC + wall * 0.4, z: 0 },
                to: { x: Math.min(xProductFront, xExitViewMax) + arrowLen * 0.25, y: rC + wall * 0.4, z: 0 },
                kind: 'velocity' as const,
                label: `v_exit`,
              },
            ]
          : []),
      ]
    : [
        {
          from: { x: xForceArrowEnd - arrowLen, y: 0, z: 0 },
          to: { x: xForceArrowEnd - 2, y: 0, z: 0 },
          kind: 'force',
          label: `F = ${fmtScaled(scaleForce(Fnow))}`,
        },
        ...(progress > 0.03
          ? [
              {
                from: { x: dieLand + r0 * 0.5, y: rPort + r0 * 0.45, z: 0 },
                to: { x: dieLand + r0 * 0.5 + arrowLen * 0.9, y: rPort + r0 * 0.45, z: 0 },
                kind: 'velocity' as const,
                label: `v_exit = ${fmt(sol.vExit, 3)} mm/s`,
              },
            ]
          : []),
      ];

  const labels: SolidLabel[] = [
    {
      at: { x: (xBilletBack + xConeStart) * 0.5, y: (rM + r0) * 0.5, z: 0 },
      text: `Billet Ø${fmt(p.D0, 3)} mm`,
      tone: 'part',
    },
    ...(p.type === 'tube'
      ? [
          {
            at: { x: dieLand + r0 * 1.25, y: -rPort * 0.8, z: rPort * 0.6 },
            text: `Tube Ø${fmt(p.Df, 3)} / Ø${fmt(p.Dm, 3)} mm`,
            tone: 'dim' as const,
          },
        ]
      : p.holes > 1
        ? [
            {
              at: { x: dieLand, y: -r0 * 0.54, z: r0 * 0.3 },
              text: `${p.holes} ports, R = ${fmt(sol.R, 3)}`,
              tone: 'dim' as const,
            },
          ]
        : [
            {
              at: { x: xDieExit + dieLand * 0.5, y: (rPort + rC) * 0.5, z: 0 },
              text: `Die 2α = ${fmt(2 * p.alpha, 3)}°`,
              tone: 'part' as const,
            },
          ]),
  ];

  const names: Record<string, string> = {
    direct: 'direct (forward) extrusion',
    indirect: 'indirect (backward) extrusion',
    hydrostatic: 'hydrostatic extrusion',
    tube: 'tube extrusion over a mandrel',
  };
  const extra: [string, string] = indirect
    ? ['No container friction', 'billet is at rest in the container, the die moves']
    : hydro
      ? ['Fluid pressure', `${fmt(sol.pMax, 3)} MPa all around: no billet–container friction`]
      : p.type === 'tube'
        ? ['Bore', `set by the mandrel, Ø${fmt(p.Dm, 3)} mm`]
        : hud[1];

  const rBound = (rC + wall) * 1.45;

  return {
    parts,
    vectors,
    labels,
    hud: [hud[0], extra, hud[2], hud[3]],
    stages,
    view: `${opts.cutaway ? '3D cutaway' : '3D view'}, ${names[p.type] ?? 'extrusion'}`,
    scale: 'To scale',
    strainMax: eMax,
    strainNote,
    clipBox: {
      min: { x: xViewMin - arrowLen * 0.9, y: -rBound, z: -rBound },
      max: { x: xExitViewMax, y: rBound, z: rBound },
    },
  };
}
