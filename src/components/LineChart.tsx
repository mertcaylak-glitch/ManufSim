import type { ChartSpec } from '../core/types';
import { fmt } from '../core/format';
import { tr } from '../i18n';
import { niceTicks } from '../core/numeric';

const W = 500;
const H = 240;
const M = { l: 74, r: 22, t: 16, b: 46 };
const COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)'];

function interpY(points: [number, number][], x: number): number {
  if (points.length === 0) return NaN;
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (x <= points[i][0]) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return points[points.length - 1][1];
}

export function LineChart({ spec, progress }: { spec: ChartSpec; progress: number }) {
  const all = spec.series.flatMap((s) => s.points).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (spec.marker) all.push(spec.marker);
  for (const m of spec.markers ?? []) if (Number.isFinite(m[0]) && Number.isFinite(m[1])) all.push(m);
  if (all.length === 0) return null;

  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const xTicks = niceTicks(Math.min(...xs), Math.max(...xs), 4);
  const yTicks = niceTicks(Math.min(0, ...ys), Math.max(...ys) * 1.05, 4);
  const x0 = Math.min(xTicks[0], ...xs);
  const x1 = Math.max(xTicks[xTicks.length - 1], ...xs);
  const y0 = Math.min(yTicks[0], ...ys);
  const y1 = Math.max(yTicks[yTicks.length - 1], ...ys);
  const sx = (x: number) => M.l + ((x - x0) / (x1 - x0 || 1)) * (W - M.l - M.r);
  const sy = (y: number) => H - M.b - ((y - y0) / (y1 - y0 || 1)) * (H - M.t - M.b);

  const cursorX = spec.cursor ? spec.cursor(progress) : undefined;
  const cursorY = cursorX !== undefined ? interpY(spec.series[0]?.points ?? [], cursorX) : undefined;

  const summary =
    tr('{title}. {y} versus {x}.').replace('{title}', tr(spec.title)).replace('{y}', tr(spec.yLabel)).replace('{x}', tr(spec.xLabel)) +
    (spec.marker ? ` ${tr('Operating point:')} ${fmt(spec.marker[0], 3)}, ${fmt(spec.marker[1], 3)}.` : '');

  return (
    <figure className="chart">
      <div className="chart-header">{tr(spec.title)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line x1={M.l} x2={W - M.r} y1={sy(t)} y2={sy(t)} className="grid" />
            <text x={M.l - 8} y={sy(t) + 3.5} textAnchor="end" className="tick">
              {fmt(t, 3)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <g key={`x${t}`}>
            <line x1={sx(t)} x2={sx(t)} y1={M.t} y2={H - M.b} className="grid" />
            <text x={sx(t)} y={H - M.b + 16} textAnchor="middle" className="tick">
              {fmt(t, 3)}
            </text>
          </g>
        ))}
        <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} className="axis" />
        <line x1={M.l} x2={M.l} y1={M.t} y2={H - M.b} className="axis" />
        <text x={(M.l + W - M.r) / 2} y={H - 8} textAnchor="middle" className="axis-label">
          {tr(spec.xLabel)}
        </text>
        <text transform={`translate(15 ${(M.t + H - M.b) / 2}) rotate(-90)`} textAnchor="middle" className="axis-label">
          {tr(spec.yLabel)}
        </text>
        {spec.series.map((s, i) => (
          <polyline
            key={s.label}
            fill="none"
            stroke={COLORS[i % COLORS.length]}
            strokeWidth={2.2}
            strokeDasharray={s.dashed ? '5 4' : undefined}
            points={s.points
              .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
              .map(([x, y]) => `${sx(x)},${sy(y)}`)
              .join(' ')}
          />
        ))}
        {(spec.markers ?? [])
          .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
          .map(([x, y], i) => (
            <circle key={`m${i}`} cx={sx(x)} cy={sy(y)} r={4.5} className="marker data" />
          ))}
        {spec.marker && Number.isFinite(spec.marker[0]) && Number.isFinite(spec.marker[1]) && (
          <circle cx={sx(spec.marker[0])} cy={sy(spec.marker[1])} r={5} className="marker" />
        )}
        {cursorX !== undefined && (
          <g>
            <line x1={sx(cursorX)} x2={sx(cursorX)} y1={M.t} y2={H - M.b} className="cursor" />
            {cursorY !== undefined && Number.isFinite(cursorY) && (
              <circle cx={sx(cursorX)} cy={sy(cursorY)} r={4.5} className="marker" />
            )}
          </g>
        )}
      </svg>
      {spec.series.length > 1 && (
        <figcaption className="legend">
          {spec.series.map((s, i) => (
            <span key={s.label}>
              <i style={{ background: COLORS[i % COLORS.length] }} className={s.dashed ? 'dashed' : ''} />
              {tr(s.label)}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
