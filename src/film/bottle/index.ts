/** The film of the PET bottle. */
import { makeFilm } from '../kit/set';
import { blowing } from './blow';
import { finishing } from './finish';
import { making } from './make';
import { C, CHAPTERS, DURATION, SHOTS } from './script';

export const BOTTLE_FILM = makeFilm(
  { id: 'bottle', title: 'PET bottle, from the pellets to the filled bottle', duration: DURATION, chapters: CHAPTERS, shots: SHOTS, poster: C.done + 6, warm: [3, 9, 16, 21, 25, 29, 33, 37, 41, 47, 55, 60, 63, 72, 78, 82, 87, 95] },
  (kit) => [...making(kit), ...blowing(kit), ...finishing(kit)],
);
