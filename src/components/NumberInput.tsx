import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { tr } from '../i18n';
import { Tex } from './Tex';

interface Props {
  label: string;
  symbol?: string;
  unit?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  help?: string;
  onChange: (v: number) => void;
}

const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/**
 * Accepts "0.5" as well as "0,5" (comma decimal separator, e.g. Turkish keyboards), "1e3", "+2" and numbers as the
 * results show them: "8×10⁻⁴", also typed as "8*10^-4".
 * Returns null when the text is not a finite number.
 */
export function parseNumber(text: string): number | null {
  const t = text
    .trim()
    .replace(/\s/g, '')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => String(SUPERSCRIPTS.indexOf(c)))
    .replace(/[−⁻]/g, '-')
    .replace(/⁺/g, '+')
    .replace(/[×x*·]10\^?(?=[+-]?\d+$)/i, 'e');
  if (!t) return null;
  // A single comma is treated as the decimal separator; reject ambiguous "1,2.3" / "1,2,3".
  if ((t.match(/,/g)?.length ?? 0) > 1 || (t.includes(',') && t.includes('.'))) return null;
  const s = t.replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
  const x = Number(s);
  return Number.isFinite(x) ? x : null;
}

function rangeText(min?: number, max?: number) {
  if (min !== undefined && max !== undefined) return `between ${min} and ${max}`;
  if (min !== undefined) return `of at least ${min}`;
  if (max !== undefined) return `of at most ${max}`;
  return '';
}

function validate(text: string, min?: number, max?: number, step?: number): string | null {
  const x = parseNumber(text);
  if (x === null) return `Enter a number ${rangeText(min, max)}`.trim() + '.';
  if ((min !== undefined && x < min) || (max !== undefined && x > max)) return `Enter a number ${rangeText(min, max)}.`;
  if (step !== undefined && step >= 1 && !Number.isInteger(x)) return 'Enter a whole number.';
  return null;
}

/** Arrow-key increment: the field step for integer fields, otherwise one unit in the second significant digit. */
function nudge(x: number, dir: 1 | -1, big: boolean, step?: number): number {
  let d: number;
  if (step !== undefined && step > 0) d = step;
  else {
    const ax = Math.abs(x);
    d = ax > 0 ? Math.pow(10, Math.floor(Math.log10(ax)) - 1) : 0.1;
  }
  if (big) d *= 10;
  const y = x + dir * d;
  return Number(y.toPrecision(12));
}

/**
 * Number field that only commits valid values and shows errors after the first blur.
 * Uses a text input (inputmode=decimal) so the comma decimal separator works in every locale.
 */
export function NumberInput({ label, symbol, unit, value, min, max, step, help, onChange }: Props) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const [raw, setRaw] = useState(String(value));
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync when the value is changed from outside (material switch, reset, restored session).
  useEffect(() => {
    if (parseNumber(raw) !== value) {
      setRaw(String(value));
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commit = (text: string) => {
    setRaw(text);
    const err = validate(text, min, max, step);
    setError(err);
    if (!err) onChange(parseNumber(text) as number);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const cur = parseNumber(raw) ?? value;
    let next = nudge(cur, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey, step);
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    e.preventDefault();
    commit(String(next));
  };

  const showError = touched && error !== null;
  const describedBy = [help ? hintId : '', showError ? errId : ''].filter(Boolean).join(' ') || undefined;

  return (
    <div className="field">
      <label htmlFor={id}>
        <span className="field-label">{label}</span>
        {symbol && (
          <span className="field-symbol">
            <Tex tex={symbol} />
          </span>
        )}
      </label>
      {help && (
        <span id={hintId} className="hint">
          {help}
        </span>
      )}
      <div className="input-unit">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={raw}
          aria-invalid={showError ? 'true' : 'false'}
          aria-describedby={describedBy}
          onChange={(e) => commit(e.currentTarget.value)}
          onKeyDown={onKeyDown}
          onBlur={() => {
            setTouched(true);
            const x = parseNumber(raw);
            // Normalise "0,5" → "0.5" once the value is accepted.
            if (x !== null && !validate(raw, min, max, step) && raw.includes(',')) setRaw(String(x));
          }}
        />
        {unit && <span className="unit">{unit}</span>}
      </div>
      <div id={errId} className="error-msg" role="alert" hidden={!showError}>
        <span aria-hidden="true">⚠</span> {error && tr(error)}
      </div>
    </div>
  );
}
