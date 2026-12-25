/** Four short texts: what it is, how it works, where it is used, limits (defects: what it is, how it forms, how to avoid it, why it matters). */
export type About = readonly [string, string, string, string];
export type AboutModule = Record<string, About>;
