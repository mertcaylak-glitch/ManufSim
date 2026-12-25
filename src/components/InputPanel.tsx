import { useId } from 'react';
import type { InputField, SelectField, Values } from '../core/types';
import { isVisible, num, str } from '../core/values';
import { NumberInput } from './NumberInput';

function SelectInput({ field, value, onChange }: { field: SelectField; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="field">
      <label htmlFor={id}>
        <span className="field-label">{field.label}</span>
      </label>
      {field.help && (
        <span id={hintId} className="hint">
          {field.help}
        </span>
      )}
      <select id={id} value={value} aria-describedby={field.help ? hintId : undefined} onChange={(e) => onChange(e.currentTarget.value)}>
        {field.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Inputs that only switch on a check or replace an estimate ("0 = not checked"): folded away unless set. */
export const isOptionalCheck = (f: InputField): boolean => f.kind === 'number' && /\(0 = (not checked|no limit|estimate|not given|off|none)\)/.test(f.label);

export function InputPanel({
  fields,
  values,
  onChange,
}: {
  fields: InputField[];
  values: Values;
  onChange: (key: string, v: number | string) => void;
}) {
  const visible = fields.filter((f) => isVisible(f, values));
  const optional = visible.filter(isOptionalCheck);
  const groups: { name: string; fields: InputField[] }[] = [];
  for (const f of visible) {
    if (optional.includes(f)) continue;
    const name = f.group ?? 'Parameters';
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push((g = { name, fields: [] }));
    g.fields.push(f);
  }
  const field = (f: InputField) =>
    f.kind === 'number' ? (
      <NumberInput
        key={f.key}
        label={f.label}
        symbol={f.symbol}
        unit={f.unit}
        min={f.min}
        max={f.max}
        step={f.step}
        help={f.help}
        value={num(values, f.key)}
        onChange={(v) => onChange(f.key, v)}
      />
    ) : (
      <SelectInput key={f.key} field={f} value={str(values, f.key)} onChange={(v) => onChange(f.key, v)} />
    );
  const set = optional.filter((f) => num(values, f.key) !== 0).length;

  return (
    <>
      {groups.map((g) => (
        <fieldset key={g.name} className="group">
          <legend>{g.name}</legend>
          {g.fields.map(field)}
        </fieldset>
      ))}
      {optional.length > 0 && (
        <details className="group optional" open={set > 0}>
          <summary>
            Optional checks <span className="fine">{set > 0 ? `${set} of ${optional.length} set` : `${optional.length}, off`}</span>
          </summary>
          {optional.map(field)}
        </details>
      )}
    </>
  );
}
