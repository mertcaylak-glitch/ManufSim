import { makeFilm } from '../kit/set';
import { finishing } from './finish';
import { forming } from './form';
import { C, CHAPTERS, DURATION, SHOTS } from './script';

/** From the wire rod to the galvanized bolt. */
export const BOLT_FILM = makeFilm(
  { id: 'bolt', title: 'Hexagon bolt, from the wire to the zinc coating', duration: DURATION, chapters: CHAPTERS, shots: SHOTS, poster: C.done + 2.6, warm: [3, 8, 12, 17, 28, 34, 40, 46, 50, 57, 66, 71, 76, 81, 90, 96] },
  (kit) => [...forming(kit), ...finishing(kit)],
);
