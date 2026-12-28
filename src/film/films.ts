import { BOLT_FILM } from './bolt';
import { BOTTLE_FILM } from './bottle';
import { CAN_FILM } from './can';
import { CYLINDER_FILM } from './cylinder';
import { SAND_CASTING } from './sandCasting';
import type { Film } from './types';

export const FILMS: Record<string, Film> = { sand: SAND_CASTING, can: CAN_FILM, bolt: BOLT_FILM, bottle: BOTTLE_FILM, cylinder: CYLINDER_FILM };
