import { useEffect, useRef, useState } from 'react';
import { Reveal } from './components/Fold';
import { Icon } from './components/Icon';
import { ProcessShell } from './components/ProcessShell';
import { SideToggle, useCollapsed } from './components/SideToggle';
import { TechDefs } from './components/svg/TechDefs';
import { loadJSON, saveJSON, type ModuleState } from './core/persist';
import { parseShareHash, type SharedView } from './core/shareUrl';
import { NAV_LABELS, PROCESS_MODULES } from './processes/registry';
import { CATEGORY_LABELS, type Category, type ProcessModule } from './core/types';

function getMetaScheme(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content || 'light dark';
}

function setMetaScheme(val: string) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) meta.content = val;
}

// categories of the menu, each with its modules
const groups: { cat: Category; mods: ProcessModule[] }[] = [];
for (const m of PROCESS_MODULES) {
  const g = groups.find((x) => x.cat === m.category);
  if (g) g.mods.push(m);
  else groups.push({ cat: m.category, mods: [m] });
}

const LEGACY_ALIASES: Record<string, string> = {
  advanced: 'abrasive',
};

interface SharedBoot {
  seq: number;
  moduleId: string;
  state: ModuleState;
  view?: SharedView;
}

export default function App() {
  const [shared, setShared] = useState<SharedBoot | undefined>(() => {
    if (typeof window === 'undefined' || !window.location.hash) return undefined;
    const parsed = parseShareHash(window.location.hash, PROCESS_MODULES);
    return parsed ? { seq: 1, ...parsed } : undefined;
  });

  const [activeId, setActiveId] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const parsed = parseShareHash(window.location.hash, PROCESS_MODULES);
      if (parsed) return parsed.moduleId;
    }
    const raw = loadJSON<string>('active');
    const saved = raw && LEGACY_ALIASES[raw] ? LEGACY_ALIASES[raw] : raw;
    return PROCESS_MODULES.some((m) => m.id === saved) ? (saved as string) : PROCESS_MODULES[0].id;
  });

  // the menu shows the main headings; pressing one opens its processes and closes the others
  const [openCat, setOpenCat] = useState<Category | null>(null);
  const [menuAway, toggleMenu] = useCollapsed('menu');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 899px)').matches
      : false,
  );
  const openBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  const active = PROCESS_MODULES.find((m) => m.id === activeId) ?? PROCESS_MODULES[0];

  useEffect(() => {
    saveJSON('active', active.id);
  }, [active.id]);

  // Listen to URL `#m=...` hash navigation
  useEffect(() => {
    const onHash = () => {
      const parsed = parseShareHash(window.location.hash, PROCESS_MODULES);
      if (!parsed) return;
      setActiveId(parsed.moduleId);
      setShared((prev) => ({ seq: (prev?.seq ?? 0) + 1, ...parsed }));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Track mobile breakpoint so `role="dialog"` and `inert` apply only when acting as a drawer
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 899px)');
    const onChange = (e: MediaQueryListEvent) => {
      setIsMobile(e.matches);
      if (!e.matches) setDrawerOpen(false);
    };
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Manage drawer modality (inert background, Escape key, focus management)
  useEffect(() => {
    const mainEl = mainRef.current as (HTMLElement & { inert?: boolean }) | null;
    if (mainEl) mainEl.inert = isMobile && drawerOpen;
    if (!isMobile || !drawerOpen) return;
    closeBtnRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        openBtnRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (mainEl) mainEl.inert = false;
    };
  }, [isMobile, drawerOpen]);

  const closeDrawer = () => {
    setDrawerOpen(false);
    openBtnRef.current?.focus({ preventScroll: true });
  };

  // Sync across tabs if localStorage changes in another tab (per dark-mode-toggle guidance)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        setMetaScheme(e.newValue ?? 'light dark');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toggleTheme = () => {
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const systemScheme = systemDark ? 'dark' : 'light';
    const currentMeta = getMetaScheme();
    const renderedScheme = currentMeta === 'light' || currentMeta === 'dark' ? currentMeta : systemScheme;
    const target = renderedScheme === 'dark' ? 'light' : 'dark';

    if (target !== systemScheme) {
      try {
        localStorage.setItem('color-scheme', target);
      } catch {}
      setMetaScheme(target);
    } else {
      try {
        localStorage.removeItem('color-scheme');
      } catch {}
      setMetaScheme('light dark');
    }
  };

  const activeShared = shared && shared.moduleId === active.id ? shared : undefined;

  return (
    <div className={menuAway ? 'app menu-away' : 'app'}>
      <TechDefs />

      <header className="mobile-bar">
        <button
          ref={openBtnRef}
          type="button"
          className="btn-tool drawer-trigger"
          aria-label="Processes menu"
          aria-expanded={drawerOpen}
          aria-controls="proc-drawer"
          onClick={() => setDrawerOpen(true)}
        >
          <Icon name="menu" />
          <span>{NAV_LABELS[active.id] ?? active.name}</span>
        </button>
        <span className="mobile-brand">ManufSim</span>
        <button type="button" className="theme-toggle" onClick={toggleTheme}>
          <span className="theme-opt-to-light">
            <Icon name="sun" /> Light
          </span>
          <span className="theme-opt-to-dark">
            <Icon name="moon" /> Dark
          </span>
        </button>
      </header>

      {isMobile && drawerOpen && <div className="drawer-backdrop" aria-hidden="true" onClick={closeDrawer} />}

      <aside
        id="proc-drawer"
        className={drawerOpen ? 'sidebar drawer-open' : 'sidebar'}
        role={isMobile && drawerOpen ? 'dialog' : undefined}
        aria-modal={isMobile && drawerOpen ? 'true' : undefined}
        aria-label={isMobile && drawerOpen ? 'Manufacturing processes drawer' : undefined}
      >
        <div className="brand">
          <h1>ManufSim</h1>
          <span className="rail-label" aria-hidden="true">Menu</span>
          <div className="brand-actions">
            <button type="button" className="theme-toggle" onClick={toggleTheme}>
              <span className="theme-opt-to-light">
                <Icon name="sun" /> Light
              </span>
              <span className="theme-opt-to-dark">
                <Icon name="moon" /> Dark
              </span>
            </button>
            <SideToggle name="Menu" side="left" collapsed={menuAway} controls="proc-nav" onToggle={toggleMenu} />
            <button
              ref={closeBtnRef}
              type="button"
              className="btn-tool drawer-close"
              aria-label="Close menu"
              onClick={closeDrawer}
            >
              <Icon name="close" />
            </button>
          </div>
        </div>
        <nav id="proc-nav" className="proc-nav" aria-label="Manufacturing processes">
          {groups.map((g) => {
            const open = openCat === g.cat;
            const here = active.category === g.cat;
            return (
              <div key={g.cat} className="nav-group">
                <button
                  type="button"
                  className={here ? 'nav-head here' : 'nav-head'}
                  aria-expanded={open}
                  aria-controls={`nav-${g.cat}`}
                  onClick={() => setOpenCat(open ? null : g.cat)}
                >
                  <span className="fold-text">
                    {CATEGORY_LABELS[g.cat]}
                    {here && !open && <span className="fold-now">{NAV_LABELS[active.id] ?? active.name}</span>}
                  </span>
                  <Icon name="chevron" />
                </button>
                <Reveal id={`nav-${g.cat}`} open={open}>
                <ul>
                  {g.mods.map((m) => {
                    const selected = m.id === active.id;
                    return (
                      <li key={m.id}>
                        <button
                          type="button"
                          className={selected ? 'nav-item active' : 'nav-item'}
                          aria-current={selected ? 'page' : undefined}
                          onClick={() => {
                            setActiveId(m.id);
                            if (isMobile) setDrawerOpen(false);
                          }}
                        >
                          {NAV_LABELS[m.id] ?? m.name}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                </Reveal>
              </div>
            );
          })}
        </nav>
      </aside>

      <main ref={mainRef} className="main">
        <ProcessShell
          key={activeShared ? `${active.id}:shared:${activeShared.seq}` : active.id}
          mod={active}
          initialShared={activeShared}
        />
      </main>
    </div>
  );
}
