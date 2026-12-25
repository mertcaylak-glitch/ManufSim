/** Geometry of one state of the casting drawings for the invariant tests: levels, contacts and final dimensions. */
import { rect } from '../../core/shapes';
import type { FrameProbe } from '../../core/types';
import { centrifugalLayout, continuousLayout, dieCastLayout, gravityLayout, hotChamberLayout, slushLayout, squeezeLayout, vacuumLayout } from './layout';
import type { CastCtx } from './parts';

export function castingFrame(c: CastCtx): FrameProbe {
  const { p, tm } = c;
  const freezing = tm.solidPhase > 0;
  const mm = (name: string, drawnMm: number, expectedMm: number) => ({ name, drawnMm, expectedMm });
  switch (p.castType) {
    case 'die_casting':
    case 'hot_chamber': {
      const L = p.castType === 'die_casting' ? dieCastLayout(c) : hotChamberLayout(c);
      const x = L.xp - L.ac - L.open + L.push;
      return {
        phase: L.ej > 0 ? 'eject' : freezing ? 'solidify' : 'fill',
        // from the end of the shot on the casting keeps its size, also while it leaves the die
        material: freezing ? [{ kind: 'plane', pts: rect(x, L.yCav + L.drop, L.ac, L.al) }] : undefined,
        rigid: { along: L.al, across: L.ac },
        final: [mm('length along the parting plane', L.al / L.k, L.alMm), mm('thickness', L.ac / L.k, L.acMm)],
        schematic: L.al > L.alMm * L.k + 0.01 || L.ac > L.acMm * L.k + 0.01,
      };
    }
    case 'squeeze': {
      const L = squeezeLayout(c);
      return {
        phase: L.ej > 0 ? 'eject' : freezing ? 'solidify' : 'pour',
        gaps: freezing && L.ej <= 0 ? { punch: L.yF - L.hNow - L.yP } : undefined,
        rigid: { width: L.w },
        final: [mm('width', L.w / L.k, L.s.w), mm('height', L.hNow / L.k, L.s.h)],
        schematic: L.w > L.s.w * L.k + 0.01 || L.h > L.s.h * L.k + 0.01,
      };
    }
    case 'vacuum': {
      const L = vacuumLayout(c);
      return { phase: L.drainU > 0 ? 'release' : L.solid ? 'solidify' : 'draw up', front: L.solid ? undefined : -L.yL, rigid: { width: L.w, height: L.h }, final: [mm('width', L.w / L.k, L.s.w), mm('height', L.h / L.k, L.s.h)] };
    }
    case 'slush': {
      const L = slushLayout(c);
      return { phase: L.tilt > 0 ? 'drain' : L.dwell > 0 ? 'dwell' : 'fill', front: L.x, final: [mm('skin as % of the half thickness', L.x * 100, c.out('skin'))] };
    }
    case 'centrifugal': {
      const L = centrifugalLayout(c);
      return { phase: freezing ? 'solidify' : 'pour', front: -L.ri, rigid: { mould: L.Rp }, final: [mm('outer diameter', (2 * L.Rp) / L.k, c.tube.D), mm('bore', (2 * L.ri) / L.k, c.tube.bore), mm('length', L.Lp / L.k, c.tube.L)] };
    }
    case 'continuous': {
      const L = continuousLayout(c);
      return { phase: L.cuts[0].done ? 'steady' : 'start-up', front: L.sHead, rigid: { strand: L.half }, final: [mm('strand thickness', (2 * L.half) / L.kz, L.b), mm('metallurgical length', L.sMet / L.kl, c.strand.Lmet * 1000)] };
    }
    default: {
      const L = gravityLayout(c);
      return {
        phase: freezing ? 'solidify' : 'fill',
        front: -L.yL,
        rigid: { width: L.cW, height: L.cH, riser: L.rW },
        final: [mm('width', L.cW / L.k, L.wMm), mm('height', L.cH / L.k, L.hMm), mm('riser diameter', L.rW / L.k, p.Driser), mm('riser height', L.rH / L.k, p.Hriser)],
      };
    }
  }
}
