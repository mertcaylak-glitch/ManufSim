import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { search } from '../core/search';
import { CATEGORY_LABELS, type Category, type ProcessModule } from '../core/types';
import { menuLabel, operationField } from '../processes/menuLabels';
import { NAV_LABELS, PROCESS_MODULES } from '../processes/registry';
import { searchEntries } from '../processes/searchEntries';
import { PRODUCT, PRODUCTS, PRODUCTS_LABEL, type Product } from '../products';
import { tr, useLang } from '../i18n';
import { Reveal } from './Fold';
import { Icon } from './Icon';

// categories of the menu, each with its modules
const groups: { cat: Category; mods: ProcessModule[] }[] = [];
for (const m of PROCESS_MODULES) {
  const g = groups.find((x) => x.cat === m.category);
  if (g) g.mods.push(m);
  else groups.push({ cat: m.category, mods: [m] });
}

/** Category and process of a module, once if they have the same name. */
const placeOf = (m: ProcessModule) => [...new Set([CATEGORY_LABELS[m.category], NAV_LABELS[m.id] ?? m.name].map((s) => tr(s, 'menu')))].join(' · ');

/** What fits the typed text, best first. The arrow keys move `at`, the field keeps the focus. */
function Results({ id, found, at, active, op, onPick }: { id: string; found: ReturnType<typeof search>; at: number; active: string; op: string; onPick: (i: number) => void }) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at, found]);
  if (found.length === 0)
    return (
      <p className="nav-none" role="status">
        {tr('Nothing found.')}
      </p>
    );
  return (
    <ul ref={list} id={id} className="nav-results" role="listbox" aria-label={tr('Search results')}>
      {found.map((e, i) => (
        <li
          key={`${e.mod}/${e.op}`}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === at}
          className={['nav-item', i === at && 'at', e.mod === active && e.op === op && 'active'].filter(Boolean).join(' ')}
          data-mod={e.mod}
          data-op={e.op}
          onMouseDown={(ev) => ev.preventDefault()}
          onClick={() => onPick(i)}
        >
          {e.names[0]}
          <span className="nav-place">{e.mod === PRODUCT ? tr(PRODUCTS_LABEL, 'menu') : placeOf(PROCESS_MODULES.find((m) => m.id === e.mod)!)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Category → process → operation. Each level shows its headings only; pressing one opens it and closes its neighbour.
 * A category with a single process opens its operations at once. Closed headings on the way to the current operation name it.
 * Text in the field on top replaces the headings by a list of what fits; `drawer`: the menu closes after a choice, so the text goes too.
 */
export function SideMenu({ active, op, product, onPick, onProduct, drawer }: { active: ProcessModule; op: string; /** Product on the screen instead of an operation. */ product?: Product; onPick: (mod: ProcessModule, op: string) => void; onProduct: (id: string) => void; drawer?: boolean }) {
  const lang = useLang();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  // the entries are in the language of the app
  const entries = useMemo(searchEntries, [lang]);
  const found = useMemo(() => search(entries, text), [entries, text]);
  const searching = text.trim() !== '';
  const type = (s: string) => {
    setText(s);
    setAt(0);
  };
  const pick = (i: number) => {
    const e = found[i];
    if (!e) return;
    setAt(i);
    if (drawer) type('');
    if (e.mod === PRODUCT) onProduct(e.op);
    else onPick(PROCESS_MODULES.find((m) => m.id === e.mod)!, e.op);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!searching || e.nativeEvent.isComposing) return;
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step) setAt((i) => (found.length ? (i + step + found.length) % found.length : 0));
    else if (e.key === 'Enter') pick(at);
    else if (e.key === 'Escape') type('');
    else return;
    e.preventDefault();
    e.stopPropagation(); // Escape clears the field first and closes the drawer the next time
  };
  const [openCat, setOpenCat] = useState<Category | typeof PRODUCT | null>(null);
  const [openMod, setOpenMod] = useState<string | null>(null);
  const now = tr(menuLabel(active, op), 'menu');

  const operations = (m: ProcessModule) => (
    <ul className="nav-ops">
      {operationField(m).options.map((o) => {
        const here = !product && m.id === active.id && o.value === op;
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
      <div className="nav-search">
        <Icon name="search" />
        <input
          ref={field}
          type="text"
          role="combobox"
          placeholder={tr('Search')}
          aria-label={tr('Search for an operation')}
          aria-expanded={searching && found.length > 0}
          aria-controls={`${id}-found`}
          aria-autocomplete="list"
          aria-activedescendant={searching && found.length > 0 ? `${id}-found-${at}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          value={text}
          onChange={(e) => type(e.currentTarget.value)}
          onKeyDown={onKey}
        />
        {text && (
          <button
            type="button"
            className="nav-clear"
            aria-label={tr('Clear the search')}
            onClick={() => {
              type('');
              field.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      {searching && <Results id={`${id}-found`} found={found} at={at} active={product ? PRODUCT : active.id} op={product?.id ?? op} onPick={pick} />}
      {!searching && (
        <div className="nav-group">
          <button type="button" className={product ? 'nav-head here' : 'nav-head'} aria-expanded={openCat === PRODUCT} aria-controls="nav-product" onClick={() => setOpenCat(openCat === PRODUCT ? null : PRODUCT)}>
            <span className="fold-text">
              {tr(PRODUCTS_LABEL, 'menu')}
              {product && openCat !== PRODUCT && <span className="fold-now">{tr(product.name, 'menu')}</span>}
            </span>
            <Icon name="chevron" />
          </button>
          <Reveal id="nav-product" open={openCat === PRODUCT}>
            <ul className="nav-ops">
              {PRODUCTS.map((p) => (
                <li key={p.id}>
                  <button type="button" className={p === product ? 'nav-item active' : 'nav-item'} aria-current={p === product ? 'page' : undefined} data-product={p.id} onClick={() => onProduct(p.id)}>
                    {tr(p.name, 'menu')}
                  </button>
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      )}
      {!searching && groups.map(({ cat, mods }) => {
        const open = openCat === cat;
        const here = !product && active.category === cat;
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
                    const hereM = !product && m.id === active.id;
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
