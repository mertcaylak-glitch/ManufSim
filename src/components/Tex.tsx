import katex from 'katex';
import { useMemo } from 'react';

/**
 * Renders inline or display TeX using KaTeX HTML output only (prevents any MathML/HTML double-layer overlap).
 * For block formulas, splits on `\\` and `\qquad` so each equation sits on its own clean row and never clips horizontally.
 */
export function Tex({ tex, block = false }: { tex: string; block?: boolean }) {
  const lines = useMemo(() => {
    if (!block) {
      return [katex.renderToString(tex, { throwOnError: false, displayMode: false, output: 'html' })];
    }
    return tex
      .split(/\\\\(?:\[[^\]]*\])?|,?\s*\\qquad\s*/g)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => katex.renderToString(line, { throwOnError: false, displayMode: true, output: 'html' }));
  }, [tex, block]);

  if (!block) {
    return <span className="tex" dangerouslySetInnerHTML={{ __html: lines[0] ?? '' }} />;
  }

  return (
    <div className="tex tex-block">
      {lines.map((html, i) => (
        <div key={i} className="tex-line" dangerouslySetInnerHTML={{ __html: html }} />
      ))}
    </div>
  );
}
