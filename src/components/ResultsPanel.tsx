import type { ComputeResult } from '../core/types';
import { fmt } from '../core/format';
import { tr, trTex } from '../i18n';
import { Fold } from './Fold';
import { Tex } from './Tex';

const LEVEL: Record<string, string> = { error: 'Error', warn: 'Warning', info: 'Note' };

function Outputs({ list }: { list: ComputeResult['outputs'] }) {
  return (
    <dl className="outputs">
      {list.map((o) => (
        <div key={o.key} className={o.primary ? 'out primary' : 'out'}>
          <dt>
            {tr(o.label)}
            {o.symbol && (
              <>
                {' '}
                <Tex tex={o.symbol} />
              </>
            )}
          </dt>
          <dd>
            {fmt(o.value, o.digits ?? 4)}
            {o.unit && <span className="unit"> {tr(o.unit)}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const count = (n: number, one: string) => (n === 0 ? '' : tr(`${n} ${one}${n === 1 ? '' : 's'}`));

/** Warnings and main results are open at the start; the remaining results are not. */
export function ResultsPanel({ result }: { result: ComputeResult }) {
  const outs = result.outputs;
  const marked = outs.filter((o) => o.primary);
  const main = marked.length > 0 ? marked : outs.slice(0, 4);
  const rest = outs.filter((o) => !main.includes(o));
  const notes = result.warnings.filter((w) => w.level === 'info').length;
  return (
    <>
      {result.warnings.length > 0 && (
        <Fold id="results:notes" title={tr('Notes and warnings')} startOpen now={[count(result.warnings.length - notes, 'warning'), count(notes, 'note')].filter(Boolean).join(', ')}>
        <ul className="warnings">
          {result.warnings.map((w, i) => (
            <li key={i} className={`warn-${w.level}`}>
              <span className="visually-hidden">{tr(LEVEL[w.level])}: </span>
              {tr(w.message)}
            </li>
          ))}
        </ul>
        </Fold>
      )}
      {main.length > 0 && (
        <Fold id="results:main" title={tr('Main results')} startOpen now={tr(`${main.length} values`)}>
          <Outputs list={main} />
        </Fold>
      )}
      {rest.length > 0 && (
        <Fold id="results:rest" title={tr('More results')} now={tr(`${rest.length} values`)}>
          <Outputs list={rest} />
        </Fold>
      )}
    </>
  );
}

/** `where`: the module of the texts, when it is not the one on the screen. */
export function StepsPanel({ result, where }: { result: ComputeResult; where?: string }) {
  if (result.steps.length === 0) return <p className="fine">{tr('No steps to show.')}</p>;
  return (
    <ol className="steps" role="list">
      {result.steps.map((s, i) => (
        <li key={i}>
          <h4>{tr(s.title, where)}</h4>
          <Tex tex={trTex(s.tex)} block />
          {s.note && <p className="fine">{tr(s.note, where)}</p>}
        </li>
      ))}
    </ol>
  );
}
