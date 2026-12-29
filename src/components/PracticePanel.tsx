import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { fmt } from '../core/format';
import { loadJSON, saveJSON } from '../core/persist';
import { checkAnswer, makeQuestion, plainLabel, practiceOps, random, type Question, type Trend } from '../core/practice';
import { buildShareHash } from '../core/shareUrl';
import { CATEGORY_LABELS, type ProcessModule } from '../core/types';
import { tr } from '../i18n';
import { getMaterial } from '../materials/materials';
import { menuLabel } from '../processes/menuLabels';
import { NAV_LABELS, PROCESS_MODULES } from '../processes/registry';
import { Icon } from './Icon';
import { parseNumber } from './NumberInput';
import { StepsPanel } from './ResultsPanel';
import { Tex } from './Tex';

type Scope = 'op' | 'category' | 'all';
const SCOPES: [Scope, string][] = [['op', 'This operation'], ['category', 'This category'], ['all', 'All topics']];
const TRENDS: [Trend, string][] = [['up', 'It increases'], ['down', 'It decreases'], ['same', 'It stays the same']];

interface Session {
  scope: Scope;
  q?: Question;
  text: string;
  verdict?: 'right' | 'near' | 'wrong';
  /** The solution was asked for without a correct answer. */
  shown: boolean;
  trend?: Trend;
}

// the open question; kept while the app runs, so looking at another process does not lose it
let session: Session | undefined;

const OPS = practiceOps(PROCESS_MODULES);

function draw(scope: Scope, mod: ProcessModule, op: string, last?: Question): Question | undefined {
  const pool = scope === 'all' ? OPS : scope === 'category' ? OPS.filter((o) => o.mod.category === mod.category) : OPS.filter((o) => o.mod === mod && o.op === op);
  const same = (q: Question) => last && q.modId === last.modId && q.op === last.op && (pool.length > 1 || (q.find.key === last.find.key && q.find.value === last.find.value));
  let q: Question | undefined;
  for (let i = 0; i < 20 && pool.length > 0 && (!q || same(q)); i++) {
    const seed = Math.floor(Math.random() * 2 ** 31);
    const at = pool[Math.floor(random(seed)() * pool.length)];
    q = makeQuestion(at.mod, at.op, seed) ?? q;
  }
  return q;
}

/** A sentence with formulas or numbers in it: "{x}" is replaced by `parts.x`, wherever the language puts it. */
function Say({ text, parts }: { text: string; parts: Record<string, ReactNode> }) {
  return (
    <>
      {text.split(/(\{[a-z]+\})/).map((s, i) => (
        <span key={i}>{/^\{[a-z]+\}$/.test(s) ? parts[s.slice(1, -1)] : s}</span>
      ))}
    </>
  );
}

export default function PracticePanel({ mod, op }: { mod: ProcessModule; op: string }) {
  const [state, setState] = useState<Session>(() => {
    if (!session) {
      const saved = loadJSON<string>('practiceScope');
      const scope: Scope = saved === 'category' || saved === 'all' ? saved : 'op';
      session = { scope, q: draw(scope, mod, op), text: '', shown: false };
    }
    return session;
  });
  const [badNumber, setBadNumber] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const update = (next: Partial<Session>) => setState((session = { ...state, ...next }));

  const next = (scope: Scope) => {
    saveJSON('practiceScope', scope);
    setBadNumber(false);
    update({ scope, q: draw(scope, mod, op, state.q), text: '', verdict: undefined, shown: false, trend: undefined });
    input.current?.focus({ preventScroll: true });
  };

  const { q, scope, text, verdict, shown, trend } = state;
  const own = q && PROCESS_MODULES.find((m) => m.id === q.modId);
  const result = useMemo(() => (q && own ? own.compute(q.state.values, getMaterial(q.state.materialId)) : undefined), [q, own]);

  const scopes = (
    <div className="practice-head-actions">
      <div className="seg-switch" role="group" aria-label={tr('Questions from')}>
        {SCOPES.map(([s, label]) => (
          <button key={s} type="button" className={s === scope ? 'seg-btn active' : 'seg-btn'} aria-pressed={s === scope} onClick={() => next(s)}>
            {tr(label)}
          </button>
        ))}
      </div>
      <button type="button" className="btn-tool" onClick={() => next(scope)}>
        <Icon name="restart" />
        {tr('New question')}
      </button>
    </div>
  );
  if (!q || !own || !result) return scopes;

  const where = q.modId;
  /** Name of a quantity with its symbol. */
  const quantity = (label: string, symbol?: string) => (
    <>
      {plainLabel(tr(label, where)).text}
      {symbol && (
        <>
          {' '}
          <Tex tex={symbol} />
        </>
      )}
    </>
  );
  const amount = (x: number, unit?: string, digits = 4) => (
    <b className="nowrap">
      {fmt(x, digits)}
      {unit && ` ${tr(unit, where)}`}
    </b>
  );
  const { find, change } = q;
  const solved = verdict === 'right' || verdict === 'near' || shown;
  const percent = (change.value / find.value - 1) * 100;

  const submit = () => {
    const x = parseNumber(text);
    setBadNumber(x === null);
    if (x === null) input.current?.focus();
    else update({ verdict: checkAnswer(x, find.value) });
  };

  const open = () => {
    const hash = buildShareHash(own, q.state);
    // the same address again starts nothing by itself
    if (window.location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else window.location.hash = hash;
    document.querySelector('.panel.stage')?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <div className="practice">
      <div className="practice-head">
        <p className="about-op">
          <span className="stage-module">{[...new Set([CATEGORY_LABELS[own.category], NAV_LABELS[own.id] ?? own.name].map((s) => tr(s, 'menu')))].join(' · ')}</span>
          {tr(menuLabel(own, q.op), 'menu')}
        </p>
        {scopes}
      </div>

      <div className="practice-body">
        <section aria-labelledby={`${id}-given`}>
          <h4 id={`${id}-given`}>{tr('Given')}</h4>
          <dl className="given">
            {q.material && (
              <div>
                <dt>{tr('Material')}</dt>
                <dd>{tr(q.material)}</dd>
              </div>
            )}
            {q.given.map((g) => {
              const zero = g.value === 0 ? plainLabel(tr(g.label, where)).zero : undefined;
              return (
                <div key={g.key}>
                  <dt>{quantity(g.label, g.symbol)}</dt>
                  <dd>
                    {typeof g.value === 'string' ? tr(g.value, where) : (zero ?? String(g.value))}
                    {typeof g.value === 'number' && !zero && g.unit && <span className="unit">{'\u00a0'}{tr(g.unit, where)}</span>}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        <section aria-labelledby={`${id}-find`}>
          <h4 id={`${id}-find`}>{tr('Find')}</h4>
          <form
            className="practice-answer"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <label htmlFor={`${id}-answer`}>{quantity(find.label, find.symbol)}</label>
            <div className="input-unit">
              <input
                ref={input}
                id={`${id}-answer`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                value={text}
                aria-invalid={badNumber}
                aria-describedby={`${id}-verdict`}
                onChange={(e) => {
                  setBadNumber(false);
                  update({ text: e.currentTarget.value, verdict: undefined });
                }}
              />
              {find.unit && <span className="unit">{tr(find.unit, where)}</span>}
              <button type="submit" className="btn primary">
                {tr('Check')}
              </button>
            </div>
          </form>
          <div id={`${id}-verdict`} role="status">
            {badNumber && <p className="verdict wrong">{tr('Enter a number.')}</p>}
            {verdict === 'right' && (
              <p className="verdict right">
                <Icon name="check" />
                <span>
                  {tr('Correct.')} {amount(find.value, find.unit, find.digits)}
                </span>
              </p>
            )}
            {verdict === 'near' && (
              <p className="verdict near">
                <span>
                  {tr('Close: the difference can come from rounding or from π = 3.')} {amount(find.value, find.unit, find.digits)}
                </span>
              </p>
            )}
            {verdict === 'wrong' && !shown && (
              <p className="verdict wrong">
                <Icon name="close" />
                <span>{tr('Not correct. Check the units and try again, or look at the solution.')}</span>
              </p>
            )}
            {verdict === 'wrong' && shown && (
              <p className="verdict wrong">
                <Icon name="close" />
                <span>
                  {tr('Not correct. The result is')} {amount(find.value, find.unit, find.digits)}
                </span>
              </p>
            )}
            {!verdict && shown && (
              <p className="verdict">
                <span>
                  {tr('The result is')} {amount(find.value, find.unit, find.digits)}
                </span>
              </p>
            )}
          </div>

          {solved && (
            <div className="practice-change">
              <h4>{tr('What changes?')}</h4>
              <p>
                <Say
                  text={change.percent > 0 ? tr('If {x} rises by 20 %, from {from} to {to}, what happens to {y}?') : tr('If {x} falls by 20 %, from {from} to {to}, what happens to {y}?')}
                  parts={{
                    x: <b>{quantity(change.label, change.symbol)}</b>,
                    from: <span className="nowrap">{fmt(change.from, 6)}</span>,
                    to: <span className="nowrap">{[fmt(change.to, 6), tr(change.unit, where)].filter(Boolean).join(' ')}</span>,
                    y: <b>{quantity(find.label, find.symbol)}</b>,
                  }}
                />
              </p>
              <div className="practice-trends" role="group" aria-label={tr('What changes?')}>
                {TRENDS.map(([t, label]) => (
                  <button
                    key={t}
                    type="button"
                    className={trend === undefined ? 'btn' : t === change.trend ? 'btn is-right' : t === trend ? 'btn is-wrong' : 'btn'}
                    aria-pressed={trend === t}
                    disabled={trend !== undefined}
                    onClick={() => update({ trend: t })}
                  >
                    {trend !== undefined && t === change.trend && <Icon name="check" />}
                    {trend === t && t !== change.trend && <Icon name="close" />}
                    {tr(label)}
                  </button>
                ))}
              </div>
              <div role="status">
                {trend && (
                  <p className={trend === change.trend ? 'verdict right' : 'verdict wrong'}>
                    <span>
                      {trend === change.trend ? tr('Correct.') : tr('Not correct.')}{' '}
                      {change.trend === 'same' ? (
                        <>
                          {tr('The result does not depend on it:')} {amount(find.value, find.unit, find.digits)}
                        </>
                      ) : (
                        <>
                          {amount(find.value, find.unit, find.digits)} → {amount(change.value, find.unit, find.digits)} <span className="nowrap">({tr(`${percent > 0 ? '+' : '−'}${fmt(Math.abs(percent), 2)} %`)})</span>
                        </>
                      )}
                    </span>
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="practice-actions">
            {solved ? (
              <button type="button" className="btn" onClick={() => next(scope)}>
                {tr('New question')}
              </button>
            ) : (
              <button type="button" className="btn" onClick={() => update({ shown: true })}>
                {tr('Show the solution')}
              </button>
            )}
            <button type="button" className="btn" onClick={open}>
              {tr('Open in the simulator')}
            </button>
          </div>
        </section>
      </div>

      {solved && (
        <section className="practice-solution" aria-labelledby={`${id}-steps`}>
          <h4 id={`${id}-steps`}>{tr('Step-by-step solution')}</h4>
          <StepsPanel result={result} where={where} />
        </section>
      )}
    </div>
  );
}
