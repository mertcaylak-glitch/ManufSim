import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from './App';
import { ProcessShell } from './components/ProcessShell';
import { CATEGORY_LABELS } from './core/types';
import { PROCESS_MODULES } from './processes/registry';

const text = (s: string) => s.replace(/&/g, '&amp;');

describe('menus start with their headings only', () => {
  it('side menu: one closed heading per category', () => {
    const html = renderToStaticMarkup(<App />);
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
    const cats = [...new Set(PROCESS_MODULES.map((m) => m.category))];
    expect(nav.match(/aria-expanded="false"/g)).toHaveLength(cats.length);
    expect(nav).not.toContain('aria-expanded="true"');
    expect(nav.match(/class="reveal"/g)).toHaveLength(cats.length);
    for (const c of cats) expect(nav).toContain(text(CATEGORY_LABELS[c]));
  });

  it.each(PROCESS_MODULES.map((m) => [m.id, m] as const))('%s: every input lies in a closed section', (_, mod) => {
    const html = renderToStaticMarkup(<ProcessShell mod={mod} />);
    const form = html.slice(html.indexOf('<form'), html.indexOf('</form>'));
    expect(form).toContain('class="fold"');
    expect(form).not.toContain('fold open');
    expect(form.slice(0, form.indexOf('class="fold"'))).not.toMatch(/<(input|select)/);
  });
});
