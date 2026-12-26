import type { V3 } from './elbow';
import type { Studio } from './studio';

export interface Chapter {
  at: number; title: string; text: string; ref?: string;
  /** Operations of the simulator that belong to this step: module and operation. */
  see?: readonly (readonly [mod: string, op: string])[];
}
/** Name of a visible object with its position in the scene and the edge of the picture its text stands at. */
export interface FilmLabel { text: string; at: V3; side: 'l' | 'r' }

export interface FilmActor {
  /** Puts everything into the state of the film time t (s); `turn` = camera angles added by the user (rad) and zoom factor. */
  update(t: number, turn?: { az: number; el: number; zoom: number }): void;
  labels(t: number): FilmLabel[];
  dispose(): void;
}
export interface Film {
  id: string;
  title: string;
  /** Length in s. */
  duration: number;
  chapters: readonly Chapter[];
  /** Time of the still picture before the first play. */
  poster: number;
  /** Times that together show every material: drawn once while the film is prepared. */
  warm: readonly number[];
  create(studio: Studio): FilmActor;
}
