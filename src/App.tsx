import { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary, Failed } from './components/ErrorBoundary';
import { Icon } from './components/Icon';
import { ProcessShell } from './components/ProcessShell';
import { ProductPage } from './components/ProductPage';
import { SideMenu } from './components/SideMenu';
import { SideToggle, useCollapsed } from './components/SideToggle';
import { TechDefs } from './components/svg/TechDefs';
import { loadJSON, loadModuleState, removeJSON, saveJSON, type ModuleState } from './core/persist';
import { parseShareHash, type SharedView } from './core/shareUrl';
import { setLang, tr, useLang } from './i18n';
import { menuLabel, operationField } from './processes/menuLabels';
import { PROCESS_MODULES } from './processes/registry';
import { parseProductHash, productOf } from './products';

function getMetaScheme(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content || 'light dark';
}

function setMetaScheme(val: string) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) meta.content = val;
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

/** Switches between English and Turkish; the button names the other language, in that language. */
function LangToggle() {
  const other = useLang() === 'en' ? 'tr' : 'en';
  const name = other === 'tr' ? 'Türkçe' : 'English';
  return (
    <button type="button" className="theme-toggle lang-toggle" lang={other} title={name} aria-label={name} onClick={() => void setLang(other)}>
      {other.toUpperCase()}
    </button>
  );
}

function ThemeToggle({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="theme-toggle" title={tr('Light or dark colors')} onClick={onClick}>
      <span className="theme-opt-to-light">
        <Icon name="sun" /> {tr('Light')}
      </span>
      <span className="theme-opt-to-dark">
        <Icon name="moon" /> {tr('Dark')}
      </span>
    </button>
  );
}

export default function App() {
  useLang(); // every text below is translated while drawing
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

  // a product instead of an operation: from the link, else from the last visit
  const [productId, setProductId] = useState<string | undefined>(() => {
    if (typeof window !== 'undefined' && window.location.hash) return parseProductHash(window.location.hash) ?? (shared ? undefined : loadJSON<string>('product'));
    return loadJSON<string>('product');
  });
  const product = productOf(productId);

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

  // the operation is chosen in the menu; without a choice it comes from the link or from the last visit
  const [picked, setPicked] = useState<{ id: string; op: string }>();
  const activeShared = shared && shared.moduleId === active.id ? shared : undefined;
  const start = useMemo(() => {
    const state = activeShared?.state ?? loadModuleState(active.id, active.inputs, active.defaultMaterial ?? 'al1100o');
    return String(state.values[operationField(active).key]);
  }, [active, activeShared]);
  const op = picked?.id === active.id ? picked.op : start;

  useEffect(() => {
    saveJSON('active', active.id);
  }, [active.id]);

  useEffect(() => {
    if (product) saveJSON('product', product.id);
    else removeJSON('product');
  }, [product]);

  /** Shows an operation: from the menu, or from a step of a product. */
  const openOperation = (id: string, value: string) => {
    // a shared link counts until another process is opened
    if (id !== active.id) setShared(undefined);
    setActiveId(id);
    setPicked({ id, op: value });
    setProductId(undefined);
    if (isMobile) setDrawerOpen(false);
  };

  // Listen to URL `#m=...` and `#p=...` hash navigation
  useEffect(() => {
    const onHash = () => {
      const asked = parseProductHash(window.location.hash);
      if (asked) { setProductId(asked); return; }
      const parsed = parseShareHash(window.location.hash, PROCESS_MODULES);
      if (!parsed) return;
      setProductId(undefined);
      setActiveId(parsed.moduleId);
      setPicked(undefined);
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

  return (
    <div className={menuAway ? 'app menu-away' : 'app'}>
      <TechDefs />

      <header className="mobile-bar">
        <button
          ref={openBtnRef}
          type="button"
          className="btn-tool drawer-trigger"
          aria-label={tr('Processes menu')}
          aria-expanded={drawerOpen}
          aria-controls="proc-drawer"
          onClick={() => setDrawerOpen(true)}
        >
          <Icon name="menu" />
          <span>{tr(product ? product.name : menuLabel(active, op), 'menu')}</span>
        </button>
        <span className="mobile-brand">ManufSim</span>
        <span className="bar-actions">
          <LangToggle />
          <ThemeToggle onClick={toggleTheme} />
        </span>
      </header>

      {isMobile && drawerOpen && <div className="drawer-backdrop" aria-hidden="true" onClick={closeDrawer} />}

      <aside
        id="proc-drawer"
        className={drawerOpen ? 'sidebar drawer-open' : 'sidebar'}
        role={isMobile && drawerOpen ? 'dialog' : undefined}
        aria-modal={isMobile && drawerOpen ? 'true' : undefined}
        aria-label={isMobile && drawerOpen ? tr('Manufacturing processes drawer') : undefined}
      >
        <div className="brand">
          <h1>ManufSim</h1>
          <span className="rail-label" aria-hidden="true">{tr('Menu')}</span>
          <div className="brand-actions">
            <LangToggle />
            <ThemeToggle onClick={toggleTheme} />
            <SideToggle name="Menu" side="left" collapsed={menuAway} controls="proc-nav" onToggle={toggleMenu} />
            <button
              ref={closeBtnRef}
              type="button"
              className="btn-tool drawer-close"
              aria-label={tr('Close menu')}
              onClick={closeDrawer}
            >
              <Icon name="close" />
            </button>
          </div>
        </div>
        <SideMenu
          active={active}
          op={op}
          drawer={isMobile}
          product={product}
          onPick={(m, value) => openOperation(m.id, value)}
          onProduct={(id) => {
            setProductId(id);
            if (isMobile) setDrawerOpen(false);
          }}
        />
      </aside>

      <main ref={mainRef} className="main">
        <ErrorBoundary
          resetKeys={[active.id, op, activeShared?.seq, product]}
          fallback={(error, retry) => (
            <section className="panel">
              <Failed error={error} title={tr('This operation could not be shown.')} text={tr('The other operations in the menu still work.')}>
                <button type="button" className="btn primary" onClick={retry}>
                  {tr('Try again')}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    // neither the saved inputs nor those of a link may bring the error back
                    removeJSON(`module:${active.id}`);
                    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
                    setShared(undefined);
                    retry();
                  }}
                >
                  {tr('Reset the inputs')}
                </button>
              </Failed>
            </section>
          )}
        >
          {product ? <ProductPage key={product.id} product={product} onSee={openOperation} /> : <ProcessShell
            key={activeShared ? `${active.id}:shared:${activeShared.seq}` : active.id}
            mod={active}
            op={op}
            initialShared={activeShared}
          />}
        </ErrorBoundary>
      </main>
    </div>
  );
}
