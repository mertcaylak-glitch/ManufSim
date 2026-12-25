import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { getMaterial } from '../materials/materials';
import { PROCESS_MODULES } from './registry';
import { selectCombos } from './testUtils';
import { ProcessShell } from '../components/ProcessShell';
import { LineChart } from '../components/LineChart';
import { ResultsPanel, StepsPanel } from '../components/ResultsPanel';

describe('Rendering every module view (server-side) without errors or NaN geometry', () => {
  for (const mod of PROCESS_MODULES) {
    it(`${mod.id}`, () => {
      const shell = renderToString(<ProcessShell mod={mod} />);
      expect(shell).not.toMatch(/NaN/);
      const m = getMaterial(mod.defaultMaterial ?? 'al1100o');
      for (const v of selectCombos(mod, 300)) {
        const result = mod.compute(v, m);
        for (const progress of [0, 0.3, 0.45, 0.75, 1]) {
          const html = renderToString(<mod.View values={v} material={m} progress={progress} result={result} />);
          expect(html, `${mod.id} @${progress} ${JSON.stringify(v)}`).not.toMatch(/NaN|Infinity|undefined/);
        }
        const charts = mod.charts?.(v, m, result) ?? [];
        for (const c of charts) expect(renderToString(<LineChart spec={c} progress={0.5} />)).not.toMatch(/NaN/);
        renderToString(<ResultsPanel result={result} />);
        renderToString(<StepsPanel result={result} />);
      }
    }, 60_000); // casting calculates the flow of the melt for every combination
  }
});
