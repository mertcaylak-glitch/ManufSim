import { useId } from 'react';
import { drawingPalette } from '../../core/colormap';
import type { Fill, Grad, Paint, Shape } from '../../core/shapes';
import type { MetalPalette } from '../../materials/materials';
import { pathD, polyPoints, signedArea, type Pt } from '../../core/geometry2d';
import { labelWidth, leaderStart } from '../../core/tech';
import { tr } from '../../i18n';
import { GRADIENT_PAINTS, PATTERN_PAINTS } from './TechDefs';

const FLAT: Partial<Record<Paint, string>> = {
  ram: 'var(--t-ram)',
  frame: 'var(--t-frame)',
  carbide: 'var(--t-carbide)',
  copper: 'var(--t-copper)',
  graphite: 'var(--t-graphite)',
  brass: 'var(--t-brass)',
  plaster: 'var(--t-plaster)',
  wax: 'var(--t-wax)',
  mush: '#d99a5b',
  polymer: 'var(--t-polymer)',
  pellet: 'var(--t-pellet)',
  resin: 'var(--t-resin)',
  fluid: 'var(--t-fluid)',
  oil: 'var(--t-oil)',
  slurry: 'var(--t-slurry)',
  gas: 'var(--t-gas)',
  accent: 'var(--accent)',
  force: 'var(--t-force)',
  velocity: 'var(--t-velocity)',
  heat: 'var(--t-heat)',
  spark: 'var(--t-spark)',
  glue: 'var(--t-glue)',
  crack: 'var(--t-force)',
  edge: 'var(--t-edge)',
  ink: 'var(--ink)',
  bg: 'var(--bg)',
  muted: 'var(--muted)',
  none: 'none',
};

function paint(f: Exclude<Fill, Grad>, pal: MetalPalette): string {
  switch (f) {
    case 'work':
      return pal.base;
    case 'fresh':
      return pal.machined;
    case 'shade':
      return pal.shadow;
    case 'chip':
      return pal.chip;
  }
  const pat = PATTERN_PAINTS[f as Paint];
  if (pat) return `url(#${pat})`;
  const gr = GRADIENT_PAINTS[f as Paint];
  if (gr) return `url(#${gr})`;
  return FLAT[f as Paint] ?? f;
}

/** Lines take one colour: a gradient follows the box of the shape, and the box of a straight line has no area, so browsers leave the line out. */
const LINE_COLOR: Partial<Record<Paint, string>> = { steel: 'var(--t-steel-d)', hot: '#dd7a34', hotv: '#dd7a34', melt: '#f4a047', polymelt: '#e7a25c', water: 'var(--t-water-d)' };
const linePaint = (f: Exclude<Fill, Grad>, pal: MetalPalette): string => LINE_COLOR[f as Paint] ?? paint(f, pal);

const isGrad = (f: Fill | undefined): f is Grad => typeof f === 'object';
const isPattern = (f: Fill | undefined): boolean => typeof f === 'string' && f in PATTERN_PAINTS;

function GradDef({ id, g }: { id: string; g: Grad }) {
  const stops = g.stops.map(([o, c, a], i) => <stop key={i} offset={o} style={{ stopColor: c, stopOpacity: a ?? 1 }} />);
  return g.g === 'lin' ? (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={g.a.x} y1={g.a.y} x2={g.b.x} y2={g.b.y}>
      {stops}
    </linearGradient>
  ) : (
    <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={g.c.x} cy={g.c.y} r={Math.max(0.01, g.r)}>
      {stops}
    </radialGradient>
  );
}

/** A label in the language of the app. The drawings are laid out for the English text: a much longer one is set smaller. */
function word(text: string, size = 10.5): { text: string; k: number; fontSize?: string } {
  const t = tr(text);
  if (t === text) return { text, k: 1 };
  const k = Math.min(1, Math.max(0.84, Math.max(labelWidth(text) * 1.3, labelWidth(text) + 8) / labelWidth(t)));
  return k > 0.98 ? { text: t, k: 1 } : { text: t, k, fontSize: `${(size * k).toFixed(2)}px` };
}
const TONE_SIZE: Record<string, number> = { note: 10, title: 11 };

const unit = (a: Pt, b: Pt) => {
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / L, y: (b.y - a.y) / L, L };
};

/** Filled arrowhead with its tip at p, pointing along (ux, uy). */
const head = (p: Pt, ux: number, uy: number, L: number, w: number) =>
  polyPoints([p, { x: p.x - ux * L - uy * w, y: p.y - uy * L + ux * w }, { x: p.x - ux * L + uy * w, y: p.y - uy * L - ux * w }]);

function Vec({ s, pal }: { s: Extract<Shape, { k: 'vec' }>; pal: MetalPalette }) {
  const u = unit(s.a, s.b);
  if (u.L < 1.5) return null;
  const w = s.w ?? 1.6;
  const hl = Math.min(u.L * 0.6, 4.5 + w * 2.6);
  const c = paint((s.stroke ?? 'velocity') as Exclude<Fill, Grad>, pal);
  const a0 = s.both ? { x: s.a.x + u.x * hl * 0.8, y: s.a.y + u.y * hl * 0.8 } : s.a;
  // label beyond the tail, on the side away from the head
  const tail = { x: s.a.x - u.x * 5, y: s.a.y - u.y * 5 };
  const anchor = Math.abs(u.x) > 0.5 ? (u.x > 0 ? 'end' : 'start') : 'middle';
  const label = s.text ? word(s.text) : undefined;
  return (
    <g opacity={s.op}>
      <line x1={a0.x} y1={a0.y} x2={s.b.x - u.x * hl * 0.8} y2={s.b.y - u.y * hl * 0.8} stroke={c} strokeWidth={w} />
      <polygon points={head(s.b, u.x, u.y, hl, hl * 0.36)} fill={c} />
      {s.both && <polygon points={head(s.a, -u.x, -u.y, hl, hl * 0.36)} fill={c} />}
      {label && (
        <text x={tail.x} y={tail.y + (Math.abs(u.x) > 0.5 ? 3.5 : u.y > 0 ? -2 : 10)} textAnchor={anchor} className="tk-text tk-vec" style={{ fill: c, fontSize: label.fontSize }}>
          {label.text}
        </text>
      )}
    </g>
  );
}

function Dim({ s }: { s: Extract<Shape, { k: 'dim' }> }) {
  const u = unit(s.a, s.b);
  const n = { x: u.y, y: -u.x };
  const a = { x: s.a.x + n.x * s.off, y: s.a.y + n.y * s.off };
  const b = { x: s.b.x + n.x * s.off, y: s.b.y + n.y * s.off };
  const sg = Math.sign(s.off) || 1;
  const ext = (p: Pt, q: Pt) => <line x1={p.x + n.x * sg * 2} y1={p.y + n.y * sg * 2} x2={q.x + n.x * sg * 4} y2={q.y + n.y * sg * 4} />;
  const tight = u.L < 22;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const vertical = Math.abs(u.x) < 0.35;
  const label = word(s.text);
  // text sits on the far side of the dimension line
  const t = vertical ? { x: mid.x + sg * n.x * 6, y: mid.y + 3.5, an: sg * n.x > 0 ? ('start' as const) : ('end' as const) } : { x: mid.x, y: mid.y + (sg * n.y > 0 ? 13 : -5), an: 'middle' as const };
  return (
    <g className="tk-dim">
      {ext(s.a, a)}
      {ext(s.b, b)}
      {tight ? (
        <>
          <line x1={a.x - u.x * 12} y1={a.y - u.y * 12} x2={a.x} y2={a.y} />
          <line x1={b.x + u.x * 12} y1={b.y + u.y * 12} x2={b.x} y2={b.y} />
          <polygon points={head(a, u.x, u.y, 7, 2.1)} />
          <polygon points={head(b, -u.x, -u.y, 7, 2.1)} />
        </>
      ) : (
        <>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
          <polygon points={head(a, -u.x, -u.y, 7, 2.1)} />
          <polygon points={head(b, u.x, u.y, 7, 2.1)} />
        </>
      )}
      <text x={t.x} y={t.y} textAnchor={t.an} className="tk-text" style={label.fontSize ? { fontSize: label.fontSize } : undefined}>
        {label.text}
      </text>
    </g>
  );
}

function Leader({ s }: { s: Extract<Shape, { k: 'leader' }> }) {
  const an = s.anchor ?? 'middle';
  const label = word(s.text);
  const start = leaderStart(s.at, s.to, label.text, an, label.k);
  return (
    <g className="tk-lead">
      <line x1={start.x} y1={start.y} x2={s.to.x} y2={s.to.y} />
      <circle cx={s.to.x} cy={s.to.y} r={1.9} />
      <text x={s.at.x} y={s.at.y} textAnchor={an} className="tk-text" style={label.fontSize ? { fontSize: label.fontSize } : undefined}>
        {label.text}
      </text>
    </g>
  );
}

interface Ctx {
  pal: MetalPalette;
  uid: string;
}

function One({ s, id, ctx }: { s: Shape; id: string; ctx: Ctx }) {
  const { pal } = ctx;
  const gid = `${ctx.uid}-${id}`;
  switch (s.k) {
    case 'text': {
      const label = word(s.text, s.size ?? TONE_SIZE[s.tone ?? '']);
      const size = label.fontSize ?? s.size;
      return (
        <text
          x={s.at.x}
          y={s.at.y}
          textAnchor={s.anchor ?? 'middle'}
          className={`tk-text${s.tone ? ` tk-${s.tone}` : ''}`}
          style={s.fill || size ? { ...(s.fill && !isGrad(s.fill) ? { fill: paint(s.fill, pal) } : {}), ...(size ? { fontSize: size } : {}) } : undefined}
        >
          {label.text}
        </text>
      );
    }
    case 'dim':
      return <Dim s={s} />;
    case 'leader':
      return <Leader s={s} />;
    case 'vec':
      return <Vec s={s} pal={pal} />;
    case 'axis':
      return <line x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} className="tk-axis" />;
    case 'group':
      return (
        <g opacity={s.op} transform={s.tf} className={s.panel ? 'tk-panel' : undefined}>
          {s.clip ? (
            <>
              <defs>
                <clipPath id={gid}>
                  <path d={[s.clip, ...(s.clips ?? []).map((l) => (signedArea(l) * signedArea(s.clip as Pt[]) < 0 ? l.slice().reverse() : l))].map((l) => pathD(l)).join(' ')} />
                </clipPath>
              </defs>
              <g clipPath={`url(#${gid})`}>
                <ShapeList shapes={s.shapes} prefix={id} ctx={ctx} />
              </g>
            </>
          ) : (
            <ShapeList shapes={s.shapes} prefix={id} ctx={ctx} />
          )}
        </g>
      );
    case 'line': {
      const g = isGrad(s.stroke) ? s.stroke : undefined;
      return (
        <>
          {g && (
            <defs>
              <GradDef id={gid} g={g} />
            </defs>
          )}
          <polyline
            className={s.note ? 'tk-pointer' : undefined}
            points={polyPoints(s.pts)}
            fill="none"
            stroke={g ? `url(#${gid})` : linePaint(s.stroke as Exclude<Fill, Grad>, pal)}
            strokeWidth={s.w ?? 1.5}
            opacity={s.op}
            strokeDasharray={s.dash}
            strokeLinejoin={s.join ?? 'round'}
            strokeLinecap={s.cap ?? 'butt'}
          />
        </>
      );
    }
    case 'circle': {
      const g = isGrad(s.fill) ? s.fill : undefined;
      const r = Math.max(0, s.r);
      const pat = isPattern(s.fill);
      const stroke = s.stroke && !isGrad(s.stroke) ? paint(s.stroke, pal) : undefined;
      const common = { r, stroke, strokeWidth: s.w ?? 1, strokeDasharray: s.dash };
      return (
        <g opacity={s.op}>
          {g && (
            <defs>
              <GradDef id={gid} g={g} />
            </defs>
          )}
          {pat ? (
            <circle {...common} transform={`translate(${s.c.x.toFixed(2)} ${s.c.y.toFixed(2)}) rotate(${(s.rot ?? 0).toFixed(2)})`} fill={paint(s.fill as Paint, pal)} />
          ) : (
            <circle {...common} cx={s.c.x} cy={s.c.y} fill={g ? `url(#${gid})` : s.fill ? paint(s.fill as Exclude<Fill, Grad>, pal) : 'none'} />
          )}
          {s.ball && <circle cx={s.c.x} cy={s.c.y} r={Math.max(0, r - 0.5)} fill="url(#tk-ball)" />}
        </g>
      );
    }
    case 'poly': {
      const g = isGrad(s.fill) ? s.fill : undefined;
      const sg = isGrad(s.stroke) ? s.stroke : undefined;
      const stroke = sg ? `url(#${gid}s)` : s.stroke ? paint(s.stroke as Exclude<Fill, Grad>, pal) : undefined;
      const fill = g ? `url(#${gid})` : s.fill ? paint(s.fill as Exclude<Fill, Grad>, pal) : 'none';
      const loops = [s.pts, ...(s.holes ?? [])];
      const d = loops.map((l) => pathD(l)).join(' ');
      const common = { fillRule: 'evenodd' as const, stroke, strokeWidth: s.stroke ? (s.w ?? 1) : undefined, strokeDasharray: s.dash, strokeLinejoin: 'round' as const };
      let body;
      if (isPattern(s.fill)) {
        // keep the hatch fixed to the part: draw in a frame that moves (and turns) with it
        const o = s.at ?? s.pts[0] ?? { x: 0, y: 0 };
        const a = ((s.rot ?? 0) * Math.PI) / 180;
        const c = Math.cos(-a);
        const n = Math.sin(-a);
        const loc = (q: Pt) => ({ x: (q.x - o.x) * c - (q.y - o.y) * n, y: (q.x - o.x) * n + (q.y - o.y) * c });
        body = <path {...common} d={loops.map((l) => pathD(l.map(loc))).join(' ')} fill={fill} transform={`translate(${o.x.toFixed(2)} ${o.y.toFixed(2)})${s.rot ? ` rotate(${s.rot.toFixed(2)})` : ''}`} />;
      } else body = <path {...common} d={d} fill={fill} />;
      const plain = s.op === undefined && !g && !sg && !s.cyl;
      if (plain) return body;
      return (
        <g opacity={s.op}>
          {(g || sg) && (
            <defs>
              {g && <GradDef id={gid} g={g} />}
              {sg && <GradDef id={`${gid}s`} g={sg} />}
            </defs>
          )}
          {body}
          {s.cyl && <path d={d} fillRule="evenodd" fill={`url(#tk-cyl-${s.cyl})`} />}
          {s.cyl && stroke && <path d={d} fill="none" stroke={stroke} strokeWidth={s.w ?? 1} strokeLinejoin="round" />}
        </g>
      );
    }
  }
}

function ShapeList({ shapes, prefix, ctx }: { shapes: Shape[]; prefix: string; ctx: Ctx }) {
  return (
    <>
      {shapes.map((s, i) => (
        <One key={i} s={s} id={`${prefix}-${i}`} ctx={ctx} />
      ))}
    </>
  );
}

/** Paints a drawing list from a pure scene function. */
export function ShapeView({ shapes, pal }: { shapes: Shape[]; pal: MetalPalette }) {
  const uid = `s${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return <ShapeList shapes={shapes} prefix="0" ctx={{ pal: drawingPalette(pal), uid }} />;
}
