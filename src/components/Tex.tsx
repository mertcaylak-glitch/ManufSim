import katex from 'katex';
import { useMemo } from 'react';

/** A number in scientific notation that carries an exponent (or a degree sign) of its own is set in parentheses first. */
const POWER_OF_NUMBER = /(-?[\d.]+\\times10\^\{-?\d+\})(?=\s*\^(\\circ)?)/g;
export const readable = (tex: string) => tex.replace(POWER_OF_NUMBER, (_, n: string, degree?: string) => (degree ? `{${n}}` : `(${n})`));

/**
 * Renders inline or display TeX using KaTeX HTML output only (prevents any MathML/HTML double-layer overlap).
 * For block formulas, splits on `\\` and `\qquad` so each equation sits on its own clean row and never clips horizontally.
 */
export function Tex({ tex, block = false }: { tex: string; block?: boolean }) {
  const lines = useMemo(() => {
    if (!block) {
      return [katex.renderToString(readable(tex), { throwOnError: false, displayMode: false, output: 'html' })];
    }
    return readable(tex)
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
