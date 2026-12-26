import type { Station } from './path';

/** Volume of a turned sheet, from the area between its two sides: does not use the volume that the stations carry. */
export function turnedVolume(q: readonly Station[]): number {
  const ring = [...q.map((s) => [s.r, s.y]), ...[...q].reverse().map((s) => [s.r + s.nr * s.t, s.y + s.ny * s.t])];
  let v = 0;
  ring.forEach(([r, y], i) => {
    const [r2, y2] = ring[(i + 1) % ring.length];
    v += ((r * r + r * r2 + r2 * r2) / 3) * (y2 - y);
  });
  return Math.abs(Math.PI * v);
}
