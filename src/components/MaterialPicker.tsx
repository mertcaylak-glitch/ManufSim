import { useId } from 'react';
import {
  MATERIALS,
  MATERIAL_PROP_META,
  type Material,
  type MaterialGroup,
  type MaterialPropKey,
} from '../materials/materials';
import { tr } from '../i18n';
import { Fold } from './Fold';
import { NumberInput } from './NumberInput';

export function MaterialPicker({
  modId,
  materialId,
  material,
  props,
  allowedGroups,
  onSelect,
  onOverride,
}: {
  modId: string;
  materialId: string;
  material: Material;
  props: MaterialPropKey[];
  allowedGroups?: MaterialGroup[];
  onSelect: (id: string) => void;
  onOverride: (key: MaterialPropKey, v: number) => void;
}) {
  const id = useId();
  const available = allowedGroups ? MATERIALS.filter((m) => allowedGroups.includes(m.group)) : MATERIALS;
  const groups = [...new Set(available.map((m) => m.group))];
  return (
    <Fold id={`${modId}:material`} title={tr('Material Properties')} now={tr(material.name)}>
      <div className="field">
        <label htmlFor={id}>
          <span className="field-label">{tr('Material library')}</span>
        </label>
        <select id={id} value={materialId} onChange={(e) => onSelect(e.currentTarget.value)}>
          {groups.map((g) => (
            <optgroup key={g} label={tr(g)}>
              {available
                .filter((m) => m.group === g)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {tr(m.name)}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      {props.map((k) => {
        const meta = MATERIAL_PROP_META[k];
        return (
          <NumberInput
            key={k}
            label={tr(meta.label)}
            symbol={meta.symbol}
            unit={tr(meta.unit)}
            min={meta.min}
            max={meta.max}
            value={material[k]}
            onChange={(v) => onOverride(k, v)}
          />
        );
      })}
    </Fold>
  );
}
