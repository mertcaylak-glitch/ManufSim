import { memo, type ReactNode } from 'react';
import type { Paint } from '../../core/shapes';

/**
 * Patterns and gradients shared by every process drawing. Mounted once (App); all ids start with `tk-`.
 * Colours come from the `--t-*` variables in styles.css so both themes and print work.
 */

/** Paints drawn with a pattern in user space: the hatch must move with the part (see ShapeView). */
export const PATTERN_PAINTS: Partial<Record<Paint, string>> = {
  die: 'tk-die',
  die2: 'tk-die2',
  tool: 'tk-tool',
  tool2: 'tk-tool2',
  sand: 'tk-sand',
  sandcore: 'tk-sandcore',
  shell: 'tk-shell',
  ceramic: 'tk-ceramic',
  refractory: 'tk-refractory',
  foam: 'tk-foam',
  wheel: 'tk-wheel',
  stone: 'tk-stone',
  powder: 'tk-powder',
  fiber: 'tk-fiber',
  rubber: 'tk-rubber',
};

/** Paints drawn with a bounding-box gradient. */
export const GRADIENT_PAINTS: Partial<Record<Paint, string>> = {
  hot: 'tk-hot',
  hotv: 'tk-hotv',
  melt: 'tk-melt',
  polymelt: 'tk-polymelt',
  water: 'tk-water',
  steel: 'tk-steel',
};

function Hatch({ id, angle, pitch, bg, ink, w = 0.9 }: { id: string; angle: number; pitch: number; bg: string; ink: string; w?: number }) {
  return (
    <pattern id={id} width={pitch} height={pitch} patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle})`}>
      <rect width={pitch} height={pitch} fill={bg} />
      <rect x={0} y={0} width={w} height={pitch} fill={ink} />
    </pattern>
  );
}

/** Deterministic speckle for granular media. */
function Speckle({ id, size, n, bg, inks, r }: { id: string; size: number; n: number; bg: string; inks: string[]; r: [number, number] }) {
  const dots: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const h = (s: number) => {
      const v = Math.sin(i * 12.9898 + s * 78.233 + size) * 43758.5453;
      return v - Math.floor(v);
    };
    // jittered grid so the texture has no holes and no visible tile seams
    const m = Math.ceil(Math.sqrt(n));
    const cell = size / m;
    const x = Math.min(size - r[1], Math.max(r[1], ((i % m) + h(1)) * cell));
    const y = Math.min(size - r[1], Math.max(r[1], (Math.floor(i / m) + h(2)) * cell));
    dots.push(<circle key={i} cx={x.toFixed(2)} cy={y.toFixed(2)} r={(r[0] + (r[1] - r[0]) * h(3)).toFixed(2)} fill={inks[i % inks.length]} />);
  }
  return (
    <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
      <rect width={size} height={size} fill={bg} />
      {dots}
    </pattern>
  );
}

function Lin({ id, x2, y2, stops }: { id: string; x2: number; y2: number; stops: [number, string, number?][] }) {
  return (
    <linearGradient id={id} x1={0} y1={0} x2={x2} y2={y2}>
      {stops.map(([o, c, a], i) => (
        <stop key={i} offset={o} style={{ stopColor: c, stopOpacity: a ?? 1 }} />
      ))}
    </linearGradient>
  );
}

// Lambert + specular profile of a turned cylinder, as black / white overlays
const CYL: [number, string, number][] = [
  [0, '#000', 0.36],
  [0.1, '#000', 0.14],
  [0.24, '#fff', 0.22],
  [0.33, '#fff', 0.42],
  [0.44, '#fff', 0.12],
  [0.64, '#000', 0.04],
  [0.88, '#000', 0.26],
  [1, '#000', 0.4],
];

export const TechDefs = memo(function TechDefs() {
  return (
    <svg width={0} height={0} aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        <Hatch id="tk-die" angle={45} pitch={7} bg="var(--t-die)" ink="var(--t-die-h)" />
        <Hatch id="tk-die2" angle={-45} pitch={7} bg="var(--t-die)" ink="var(--t-die-h)" />
        <Hatch id="tk-tool" angle={45} pitch={4.6} bg="var(--t-tool)" ink="var(--t-tool-h)" w={0.8} />
        <Hatch id="tk-tool2" angle={-45} pitch={4.6} bg="var(--t-tool)" ink="var(--t-tool-h)" w={0.8} />
        <Speckle id="tk-sand" size={43} n={144} bg="var(--t-sand)" inks={['var(--t-sand-1)', 'var(--t-sand-2)', 'var(--t-sand-1)']} r={[0.45, 1.0]} />
        <Speckle id="tk-sandcore" size={37} n={144} bg="var(--t-core)" inks={['var(--t-sand-1)', 'var(--t-sand-2)']} r={[0.45, 0.9]} />
        <Speckle id="tk-shell" size={18} n={64} bg="var(--t-shell)" inks={['var(--t-shell-1)', 'var(--t-sand-2)']} r={[0.4, 0.85]} />
        <Speckle id="tk-ceramic" size={22} n={36} bg="var(--t-ceramic)" inks={['var(--t-ceramic-1)']} r={[0.4, 0.8]} />
        <Speckle id="tk-foam" size={20} n={36} bg="var(--t-foam)" inks={['var(--t-foam-1)']} r={[0.9, 1.5]} />
        <Speckle id="tk-wheel" size={37} n={196} bg="var(--t-wheel)" inks={['var(--t-wheel-1)', 'var(--t-wheel-2)', 'var(--t-wheel-1)']} r={[0.6, 1.25]} />
        <Speckle id="tk-stone" size={29} n={196} bg="var(--t-stone)" inks={['var(--t-wheel-1)', 'var(--t-wheel-2)']} r={[0.4, 0.8]} />
        <Speckle id="tk-powder" size={31} n={225} bg="var(--t-powder)" inks={['var(--t-powder-1)', 'var(--t-powder-2)']} r={[0.7, 1.05]} />
        <Speckle id="tk-rubber" size={26} n={81} bg="var(--t-rubber)" inks={['var(--t-rubber-1)']} r={[0.4, 0.6]} />
        <pattern id="tk-refractory" width={22} height={14} patternUnits="userSpaceOnUse">
          <rect width={22} height={14} fill="var(--t-refr)" />
          <path d="M0 0H22M0 7H22M6 0V7M17 7V14" stroke="var(--t-refr-1)" strokeWidth={0.8} fill="none" />
        </pattern>
        <pattern id="tk-fiber" width={4} height={4} patternUnits="userSpaceOnUse">
          <rect width={4} height={4} fill="var(--t-resin)" />
          <rect y={0.6} width={4} height={1.3} fill="var(--t-fiber)" />
          <rect y={2.8} width={4} height={0.8} fill="var(--t-fiber)" />
        </pattern>

        <Lin id="tk-cyl-x" x2={0} y2={1} stops={CYL} />
        <Lin id="tk-cyl-y" x2={1} y2={0} stops={CYL} />
        <Lin id="tk-steel" x2={0} y2={1} stops={[[0, 'var(--t-steel-l)'], [1, 'var(--t-steel-d)']]} />
        <Lin id="tk-hot" x2={0} y2={1} stops={[[0, '#9c3a1b'], [0.14, '#c9541f'], [0.5, '#ee9a4d'], [0.86, '#c9541f'], [1, '#9c3a1b']]} />
        <Lin id="tk-hotv" x2={1} y2={0} stops={[[0, '#9c3a1b'], [0.14, '#c9541f'], [0.5, '#ee9a4d'], [0.86, '#c9541f'], [1, '#9c3a1b']]} />
        <Lin id="tk-melt" x2={0} y2={1} stops={[[0, '#ffd795'], [0.1, '#fbb65a'], [1, '#ec8a35']]} />
        <Lin id="tk-polymelt" x2={0} y2={1} stops={[[0, '#e7a25c'], [0.5, '#f0bd80'], [1, '#d98a44']]} />
        <Lin id="tk-water" x2={0} y2={1} stops={[[0, 'var(--t-water)'], [1, 'var(--t-water-d)']]} />
        <radialGradient id="tk-ball" cx={0.36} cy={0.32} r={0.78}>
          <stop offset={0} stopColor="#fff" stopOpacity={0.42} />
          <stop offset={0.45} stopColor="#fff" stopOpacity={0.06} />
          <stop offset={0.8} stopColor="#000" stopOpacity={0.1} />
          <stop offset={1} stopColor="#000" stopOpacity={0.3} />
        </radialGradient>
        <radialGradient id="tk-glow">
          <stop offset={0} stopColor="#fff6da" stopOpacity={1} />
          <stop offset={0.25} stopColor="#ffd27a" stopOpacity={0.9} />
          <stop offset={0.6} stopColor="#f08a2c" stopOpacity={0.35} />
          <stop offset={1} stopColor="#f08a2c" stopOpacity={0} />
        </radialGradient>
      </defs>
    </svg>
  );
});
