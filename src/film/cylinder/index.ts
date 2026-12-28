import { makeFilm } from '../kit/set';
import { framing } from './final';
import { turning } from './lathe';
import { C, CHAPTERS, DURATION, SHOTS, T } from './script';
import { shop } from './shop';
import { opening } from './tube';

/** From the hot billet to the tested hydraulic cylinder. */
export const CYLINDER_FILM = makeFilm(
  { id: 'cylinder', title: 'Hydraulic cylinder, from the tube to the pressure test', duration: DURATION, chapters: CHAPTERS, shots: SHOTS, poster: 4.4, warm: [3, 10, 15, 22, 33, C.bore + 2, 44, 50, 56, 61, 68, 73, 77, 81, 88, T.chrome + 2, 99, 108, 114, 125, 128, 136] },
  (kit) => [...framing(kit), ...opening(kit), ...turning(kit), ...shop(kit)],
);
