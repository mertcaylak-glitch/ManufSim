import { lazy, Suspense, useState } from 'react';
import { loadJSON, saveJSON } from '../core/persist';
import { setScope, tr } from '../i18n';
import { PRODUCT, productHash, PRODUCTS_LABEL, type Product } from '../products';
import { CopyLinkButton } from './CopyLinkButton';
import { Icon } from './Icon';

const LazyFilmView = lazy(() => import('./three/FilmView'));

const link = (id: string) => {
  const { protocol, origin, pathname, search } = window.location;
  return protocol.startsWith('http') ? `${origin}${pathname}${search}${productHash(id)}` : productHash(id);
};

/** One product: the film of all its steps, and from every step the way to the operation in the simulator. */
export function ProductPage({ product, onSee }: { product: Product; onSee: (mod: string, op: string) => void }) {
  setScope(PRODUCT);
  const [labels, setLabels] = useState(() => loadJSON<boolean>('labels') !== false);
  return (
    <div className="shell product">
      <section className="panel stage" aria-labelledby="stage-h">
        <div className="stage-head">
          <h2 id="stage-h">
            <span className="stage-module">{tr(PRODUCTS_LABEL, 'menu')}</span>
            {tr(product.name, 'menu')}
          </h2>
          <div className="stage-actions">
            <button
              type="button"
              className="btn-tool labels-btn"
              aria-pressed={labels}
              title={tr(labels ? 'Hide the text on the drawing' : 'Show the text on the drawing')}
              onClick={() => {
                setLabels(!labels);
                saveJSON('labels', !labels);
              }}
            >
              <Icon name={labels ? 'eye' : 'eyeOff'} />
              <span>{tr('Labels')}</span>
            </button>
            <CopyLinkButton getUrl={() => link(product.id)} onSyncHash={() => window.history.replaceState(null, '', productHash(product.id))} />
          </div>
        </div>
        <div className={labels ? 'view' : 'view labels-off'}>
          <Suspense fallback={<div className="view-empty">{tr('Loading the film…')}</div>}>
            <LazyFilmView key={product.film} filmId={product.film} labels={labels} onSee={onSee} />
          </Suspense>
        </div>
      </section>
    </div>
  );
}
