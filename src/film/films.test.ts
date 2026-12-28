import { describe, expect, it } from 'vitest';
import { menuLabel, operationField } from '../processes/menuLabels';
import { PROCESS_MODULES } from '../processes/registry';
import { parseProductHash, productHash, productOf, PRODUCTS } from '../products';
import { SHOTS as BOLT } from './bolt/script';
import { SHOTS as BOTTLE } from './bottle/script';
import { SHOTS as CAN } from './can/script';
import { SHOTS as CYLINDER } from './cylinder/script';
import { FILMS } from './films';
import { SHOTS as SAND } from './sandScript';
import { dipAt, shotAt, shotCam, type Shot } from './timing';

const SHOTS: Record<string, readonly Shot[]> = { can: CAN, bolt: BOLT, bottle: BOTTLE, cylinder: CYLINDER, sand: SAND };

describe.each(Object.values(FILMS).map((f) => [f.id, f] as const))('film %s', (id, film) => {
  const times = Array.from({ length: Math.floor(film.duration * 10) }, (_, i) => i / 10);
  it('has chapters in order, each with a title and a text, over the whole length', () => {
    expect(film.chapters[0].at).toBe(0);
    film.chapters.forEach((c, i) => {
      expect(c.title.length).toBeGreaterThan(3);
      expect(c.title).not.toContain('(');
      expect(c.text.length).toBeGreaterThan(40);
      expect((film.chapters[i + 1]?.at ?? film.duration) - c.at, c.title).toBeGreaterThan(4);
    });
    expect(film.poster).toBeLessThan(film.duration);
    for (const w of film.warm) expect(w).toBeLessThan(film.duration);
  });
  it('gives enough time to read the text of a chapter', () => {
    // fast readers manage about 25 letters per second; the film can also be paused
    film.chapters.forEach((c, i) => expect(c.text.length / ((film.chapters[i + 1]?.at ?? film.duration) - c.at), c.title).toBeLessThan(50));
  });
  it('leads to operations that exist', () => {
    for (const [mod, op] of film.chapters.flatMap((c) => c.see ?? [])) {
      const m = PROCESS_MODULES.find((x) => x.id === mod);
      expect(m, mod).toBeDefined();
      expect(operationField(m!).options.map((o) => o.value), `${mod}/${op}`).toContain(op);
      expect(menuLabel(m!, op).length).toBeGreaterThan(2);
    }
  });
  it('warms up every chapter once', () => {
    film.chapters.forEach((c, i) => expect(film.warm.some((w) => w >= c.at && w < (film.chapters[i + 1]?.at ?? film.duration)), c.title).toBe(true));
  });
  it('moves the camera smoothly within a shot and goes dark only for moments', () => {
    const shots = SHOTS[id];
    for (let i = 1; i < times.length; i++) {
      const [a, b] = [times[i - 1], times[i]];
      const k = shotAt(shots, a);
      if (k !== shotAt(shots, b)) continue;
      const [p, q] = [shotCam(shots[k], a), shotCam(shots[k], b)];
      expect(Math.abs(p.az - q.az), `${b} s`).toBeLessThan(3);
      expect(Math.abs(p.el - q.el), `${b} s`).toBeLessThan(3);
      expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z, p.d - q.d) / q.d, `${b} s`).toBeLessThan(0.08);
    }
    expect(times.filter((t) => dipAt(shots, t) > 0.9).length / times.length).toBeLessThan(0.05);
  });
});

describe('products', () => {
  it('each has a film and a short name of its own', () => {
    for (const p of PRODUCTS) { expect(FILMS[p.film], p.id).toBeDefined(); expect(p.name.length).toBeLessThanOrEqual(27); }
    expect(new Set(PRODUCTS.map((p) => p.name)).size).toBe(PRODUCTS.length);
  });
  it('can be opened by a link', () => {
    for (const p of PRODUCTS) expect(productOf(parseProductHash(productHash(p.id)))).toBe(p);
    for (const h of ['', '#', '#m=rolling', '#p=', '#p=car']) expect(parseProductHash(h)).toBeUndefined();
  });
});
