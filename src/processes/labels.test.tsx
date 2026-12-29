/**
 * "Labels" switch: text on the drawing disappears, the charts and details beside it (class `tk-panel`) keep theirs. So
 * every box filled with the panel colour has to lie inside such a group.
 */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PROCESS_MODULES } from './registry';
import { materialOf, starts } from './testUtils';

/** Filled panel boxes outside a `tk-panel` group. */
function strayPanels(html: string): number {
  let depth = 0;
  const open: boolean[] = [];
  let stray = 0;
  for (const m of html.matchAll(/<g\b([^>]*)>|<\/g>|<polygon\b([^>]*)>|<path\b([^>]*)>/g)) {
    if (m[0] === '</g>') {
      if (open.pop()) depth--;
    } else if (m[0].startsWith('<g')) {
      const p = /class="tk-panel"/.test(m[1]);
      open.push(p);
      if (p) depth++;
    } else if (depth === 0 && /var\(--panel\)/.test(m[0])) stray++;
  }
  return stray;
}

describe('labels can be switched off', () => {
  for (const mod of PROCESS_MODULES) {
    it(`${mod.id}: every panel beside the drawing is marked as one`, () => {
      for (const v of starts(mod)) {
        const m = materialOf(mod, v);
        const html = renderToStaticMarkup(<mod.View values={v} material={m} progress={0.5} result={mod.compute(v, m)} />);
        expect(strayPanels(html), String(v[mod.inputs[0].key])).toBe(0);
      }
    });
  }
});
