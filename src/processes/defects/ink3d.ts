/** Lines of a drawing as thin raised strips on the section face: metal fibres, cracks and laps. */
import type { Pt } from '../../core/geometry2d';
import type { Kit } from '../../core/kit3d';
import type { TriangleMesh } from '../../core/solid3d';

export function ink(k: Kit, lines: readonly (readonly Pt[])[], w: number, z0: number, z1: number): TriangleMesh {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const vert = (x: number, y: number, z: number, n: readonly number[]) => { const q = k.at(x, y, z); pos.push(q.x, q.y, q.z); nrm.push(n[0], -n[1], n[2]); return pos.length / 3 - 1; };
  for (const raw of lines) {
    const l = raw.filter((q, i) => i === 0 || Math.hypot(q.x - raw[i - 1].x, q.y - raw[i - 1].y) > 1e-3);
    if (l.length < 2) continue;
    // normal of the line (y down: to its right), mean of the two neighbours
    const dir = l.slice(1).map((b, i) => { const a = l[i]; const d = Math.hypot(b.x - a.x, b.y - a.y); return [(b.x - a.x) / d, (b.y - a.y) / d]; });
    const side = l.map((_, i) => {
      const [a, b] = [dir[Math.max(0, i - 1)], dir[Math.min(dir.length - 1, i)]];
      const [x, y] = [-(a[1] + b[1]), a[0] + b[0]];
      const d = Math.hypot(x, y);
      return d < 0.3 ? [-b[1], b[0]] : [x / d, y / d];
    });
    const rows = l.map((q, i) => {
      const [nx, ny] = side[i];
      const [rx, ry, lx, ly] = [q.x + (nx * w) / 2, q.y + (ny * w) / 2, q.x - (nx * w) / 2, q.y - (ny * w) / 2];
      const [r, s] = [[nx, ny, 0], [-nx, -ny, 0]];
      return [vert(lx, ly, z1, [0, 0, 1]), vert(rx, ry, z1, [0, 0, 1]), vert(rx, ry, z1, r), vert(rx, ry, z0, r), vert(rx, ry, z0, [0, 0, -1]), vert(lx, ly, z0, [0, 0, -1]), vert(lx, ly, z0, s), vert(lx, ly, z1, s)];
    });
    for (let i = 0; i + 1 < rows.length; i++) for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7]]) {
      const [p, q] = [rows[i], rows[i + 1]];
      idx.push(p[a], p[b], q[b], p[a], q[b], q[a]);
    }
    const [f, e] = [rows[0], rows[rows.length - 1]];
    idx.push(f[0], f[5], f[4], f[0], f[4], f[1], e[0], e[1], e[4], e[0], e[4], e[5]);
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
}
