import { useState } from 'react';
import { loadJSON, saveJSON } from '../core/persist';
import { tr } from '../i18n';
import { Icon } from './Icon';

/** Whether a side column is pushed to the edge; remembered across modules and restarts. */
export function useCollapsed(name: 'menu' | 'inputs' | 'results'): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => loadJSON<boolean>(`collapsed:${name}`) === true);
  return [
    collapsed,
    () => {
      setCollapsed(!collapsed);
      saveJSON(`collapsed:${name}`, !collapsed);
    },
  ];
}

/** Pushes a column to its edge and brings it back. While the column is a narrow strip, the whole strip is the button. */
export function SideToggle({ name, side, collapsed, controls, onToggle }: { name: string; side: 'left' | 'right'; collapsed: boolean; controls: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`side-toggle to-${side}`}
      aria-label={tr(name)}
      aria-expanded={!collapsed}
      aria-controls={controls}
      title={tr(`${collapsed ? 'Show' : 'Hide'} ${name}`)}
      onClick={onToggle}
    >
      <Icon name="sides" />
    </button>
  );
}
