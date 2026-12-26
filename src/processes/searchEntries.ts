import type { SearchEntry } from '../core/search';
import { CATEGORY_LABELS } from '../core/types';
import { tr } from '../i18n';
import { PRODUCT, PRODUCTS, PRODUCTS_LABEL } from '../products';
import { menuLabel, operationField } from './menuLabels';
import { NAV_LABELS, PROCESS_MODULES } from './registry';

const both = (s: string) => [...new Set([tr(s, 'menu'), s])];

/** Every operation, then every product, with the words it can be found by, in the language of the app and in English. */
export const searchEntries = (): SearchEntry[] => [
  ...PROCESS_MODULES.flatMap((m) =>
    operationField(m).options.map((o) => {
      const name = menuLabel(m, o.value);
      const process = NAV_LABELS[m.id] ?? m.name;
      const category = CATEGORY_LABELS[m.category];
      return {
        mod: m.id,
        op: o.value,
        names: [...new Set([tr(name, 'menu'), name])],
        more: [...new Set([tr(o.label, m.id), o.label])],
        group: [...new Set([tr(process, 'menu'), process, tr(category, 'menu'), category])],
      };
    }),
  ),
  ...PRODUCTS.map((p) => ({ mod: PRODUCT, op: p.id, names: both(p.name), more: p.words.flatMap(both), group: both(PRODUCTS_LABEL) })),
];
