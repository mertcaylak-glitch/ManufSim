/** The film of the beverage can. */
import { makeFilm } from '../kit/set';
import { closing } from './close';
import { finishing } from './finish';
import { forming } from './form';
import { C, CHAPTERS, DURATION, SHOTS } from './script';

export const CAN_FILM = makeFilm(
  { id: 'can', title: 'Beverage can, from the slab to the sealed can', duration: DURATION, chapters: CHAPTERS, shots: SHOTS, poster: C.done + 5, warm: [3, 9, 14, 21, 27, 35, 46, 52, 58, 66, 73, 77, 83, 90, 93, 100, 108, 113, 117, 120, 124, 131] },
  (kit) => [...forming(kit), ...finishing(kit), ...closing(kit)],
);
