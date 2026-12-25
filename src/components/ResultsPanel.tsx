import type { ComputeResult } from '../core/types';
import { fmt } from '../core/format';
import { Tex } from './Tex';

const LEVEL: Record<string, string> = { error: 'Error', warn: 'Warning', info: 'Note' };

function Outputs({ list }: { list: ComputeResult['outputs'] }) {
  return (
    <dl className="outputs">
      {list.map((o) => (
        <div key={o.key} className={o.primary ? 'out primary' : 'out'}>
          <dt>
            {o.label}
            {o.symbol && (
              <>
                {' '}
                <Tex tex={o.symbol} />
              </>
            )}
          </dt>
          <dd>
            {fmt(o.value, o.digits ?? 4)}
            {o.unit && <span className="unit"> {o.unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Warnings, then the main results; the remaining results fold away under "All results". */
export function ResultsPanel({ result }: { result: ComputeResult }) {
  const outs = result.outputs;
  const marked = outs.filter((o) => o.primary);
  const main = marked.length > 0 ? marked : outs.slice(0, 4);
  const rest = outs.filter((o) => !main.includes(o));
  return (
    <>
      {result.warnings.length > 0 && (
        <ul className="warnings">
          {result.warnings.map((w, i) => (
            <li key={i} className={`warn-${w.level}`}>
              <span className="visually-hidden">{LEVEL[w.level]}: </span>
              {w.message}
            </li>
          ))}
        </ul>
      )}
      <Outputs list={main} />
      {rest.length > 0 && (
        <details className="more-results">
          <summary>All results ({outs.length})</summary>
          <Outputs list={rest} />
        </details>
      )}
    </>
  );
}

export function StepsPanel({ result }: { result: ComputeResult }) {
  if (result.steps.length === 0) return <p className="fine">No steps to show.</p>;
  return (
    <ol className="steps">
      {result.steps.map((s, i) => (
        <li key={i}>
          <h4>{s.title}</h4>
          <Tex tex={s.tex} block />
          {s.note && <p className="fine">{s.note}</p>}
        </li>
      ))}
    </ol>
  );
}
