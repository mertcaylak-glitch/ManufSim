import { useState } from 'react';
import { CATEGORY_LABELS, type Category, type ProcessModule } from '../core/types';
import { menuLabel, operationField } from '../processes/menuLabels';
import { NAV_LABELS, PROCESS_MODULES } from '../processes/registry';
import { tr } from '../i18n';
import { Reveal } from './Fold';
import { Icon } from './Icon';

// categories of the menu, each with its modules
const groups: { cat: Category; mods: ProcessModule[] }[] = [];
for (const m of PROCESS_MODULES) {
  const g = groups.find((x) => x.cat === m.category);
  if (g) g.mods.push(m);
  else groups.push({ cat: m.category, mods: [m] });
}

/**
 * Category → process → operation. Each level shows its headings only; pressing one opens it and closes its neighbour.
 * A category with a single process opens its operations at once. Closed headings on the way to the current operation name it.
 */
export function SideMenu({ active, op, onPick }: { active: ProcessModule; op: string; onPick: (mod: ProcessModule, op: string) => void }) {
  const [openCat, setOpenCat] = useState<Category | null>(null);
  const [openMod, setOpenMod] = useState<string | null>(null);
  const now = tr(menuLabel(active, op), 'menu');

  const operations = (m: ProcessModule) => (
    <ul className="nav-ops">
      {operationField(m).options.map((o) => {
        const here = m.id === active.id && o.value === op;
        return (
          <li key={o.value}>
            <button
              type="button"
              className={here ? 'nav-item active' : 'nav-item'}
              aria-current={here ? 'page' : undefined}
              data-mod={m.id}
              data-op={o.value}
              onClick={() => onPick(m, o.value)}
            >
              {tr(menuLabel(m, o.value), 'menu')}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav id="proc-nav" className="proc-nav" aria-label={tr('Manufacturing processes')}>
      {groups.map(({ cat, mods }) => {
        const open = openCat === cat;
        const here = active.category === cat;
        return (
          <div key={cat} className="nav-group">
            <button
              type="button"
              className={here ? 'nav-head here' : 'nav-head'}
              aria-expanded={open}
              aria-controls={`nav-${cat}`}
              onClick={() => {
                setOpenCat(open ? null : cat);
                // coming back to the current category shows the current operation
                setOpenMod(here ? active.id : null);
              }}
            >
              <span className="fold-text">
                {tr(CATEGORY_LABELS[cat], 'menu')}
                {here && !open && <span className="fold-now">{now}</span>}
              </span>
              <Icon name="chevron" />
            </button>
            <Reveal id={`nav-${cat}`} open={open}>
              {mods.length === 1
                ? operations(mods[0])
                : mods.map((m) => {
                    const openM = openMod === m.id;
                    const hereM = m.id === active.id;
                    return (
                      <div key={m.id} className="nav-sub">
                        <button
                          type="button"
                          className={hereM ? 'nav-head here' : 'nav-head'}
                          aria-expanded={openM}
                          aria-controls={`nav-${m.id}`}
                          onClick={() => setOpenMod(openM ? null : m.id)}
                        >
                          <span className="fold-text">
                            {tr(NAV_LABELS[m.id] ?? m.name, 'menu')}
                            {hereM && !openM && <span className="fold-now">{now}</span>}
                          </span>
                          <Icon name="chevron" />
                        </button>
                        <Reveal id={`nav-${m.id}`} open={open && openM}>
                          {operations(m)}
                        </Reveal>
                      </div>
                    );
                  })}
            </Reveal>
          </div>
        );
      })}
    </nav>
  );
}
