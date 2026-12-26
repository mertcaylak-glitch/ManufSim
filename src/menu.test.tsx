import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from './App';
import { ProcessShell } from './components/ProcessShell';
import { CATEGORY_LABELS } from './core/types';
import { menuLabel, operationField } from './processes/menuLabels';
import { PROCESS_MODULES } from './processes/registry';
import { PRODUCTS } from './products';

const text = (s: string) => s.replace(/&/g, '&amp;');
const modules = PROCESS_MODULES.map((m) => [m.id, m] as const);

describe('side menu', () => {
  const html = renderToStaticMarkup(<App />);
  const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));

  it('starts with closed headings', () => {
    expect(nav).not.toContain('aria-expanded="true"');
    expect(nav).not.toContain('reveal open');
    for (const m of PROCESS_MODULES) expect(nav).toContain(text(CATEGORY_LABELS[m.category]));
  });

  it('has the products on top', () => {
    for (const p of PRODUCTS) expect(nav).toContain(`data-product="${p.id}"`);
    expect(nav.indexOf('nav-product')).toBeLessThan(nav.indexOf('data-mod'));
  });

  it.each(modules)('%s: every operation is there under a short name of its own', (id, mod) => {
    const names = operationField(mod).options.map((o) => menuLabel(mod, o.value));
    for (const o of operationField(mod).options) expect(nav).toContain(`data-mod="${id}" data-op="${o.value}"`);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n.length, n).toBeLessThanOrEqual(27);
  });
});

describe('input column', () => {
  it.each(modules)('%s: closed sections, without the operation', (_, mod) => {
    for (const o of operationField(mod).options) {
      const html = renderToStaticMarkup(<ProcessShell mod={mod} op={o.value} />);
      // the title is the short name; the explanation belongs to "About this process"
      const title = html.slice(html.indexOf('id="stage-h"'), html.indexOf('</h2>', html.indexOf('id="stage-h"')));
      expect(title.endsWith(text(menuLabel(mod, o.value)))).toBe(true);
      if (!html.includes('id="inputs-body"')) continue;
      const form = html.slice(html.indexOf('<form'), html.indexOf('</form>'));
      expect(form).toContain('class="fold"');
      expect(form).not.toContain('fold open');
      expect(form.slice(0, form.indexOf('class="fold"'))).not.toMatch(/<(input|select)/);
      expect(form).not.toContain(`>${text(operationField(mod).label)}<`);
    }
  });
});
