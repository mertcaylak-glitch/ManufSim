// For drive-ui ({ "file": … }): every operation in English and in Turkish. Lists Turkish labels that leave the drawing or
// cover another label where the English ones do not, and texts of the page that are cut off.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
const lang = async (l) => { if (document.documentElement.lang !== l) { document.querySelector('.sidebar .lang-toggle').click(); for (let i = 0; i < 200 && document.documentElement.lang !== l; i++) await wait(10); await wait(0); } };
const measure = () => {
  const svg = document.querySelector('.sheet svg');
  if (!svg) return { t: [], out: [], hit: [] };
  const b = svg.getBoundingClientRect(); const k = svg.viewBox.baseVal.width / b.width;
  const t = [...svg.querySelectorAll('text')].map((e) => { const r = e.getBoundingClientRect(); return { s: e.textContent, x0: (r.left - b.left) * k, x1: (r.right - b.left) * k, y0: (r.top - b.top) * k + 2, y1: (r.bottom - b.top) * k - 2 }; });
  const W = b.width * k;
  // the picture ends at the sheet, or earlier where a group is clipped
  const over = [...svg.querySelectorAll('text')].map((e, i) => {
    let [l, r] = [0, W];
    for (let g = e.closest('g[clip-path]'); g && svg.contains(g); g = g.parentElement.closest('g[clip-path]')) {
      const c = document.getElementById(g.getAttribute('clip-path').slice(5, -1)); const q = c?.firstElementChild; if (!q) continue;
      const x = q.getBBox(); const m = g.getCTM(); const s = svg.getCTM(); const f = (v) => (v * m.a + m.e - s.e) / s.a;
      l = Math.max(l, f(x.x)); r = Math.min(r, f(x.x + x.width));
    }
    return Math.max(0, l - t[i].x0, t[i].x1 - r);
  });
  const hit = new Map();
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
    const w = Math.min(t[i].x1, t[j].x1) - Math.max(t[i].x0, t[j].x0); const h = Math.min(t[i].y1, t[j].y1) - Math.max(t[i].y0, t[j].y0);
    if (w > -3 && h > 1) hit.set(i + ',' + j, w);
  }
  return { t, over, hit };
};
const found = new Map(); const seen = { ops: 0, texts: 0, changed: 0 };
const note = (op, kind, text, size) => { const k = op + ' ' + kind + ' ' + text.replace(/\d+(\.\d+)?/g, '#'); if (!found.has(k) || found.get(k).size < size) found.set(k, { op, kind, text, size: Math.round(size) }); };
const cut = (op) => { for (const e of document.querySelectorAll('.stage-name, .nav-item, .seg-btn, .btn-tool span, .sheet figcaption > span, .chart-header, .view-hud strong')) if (e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') note(op, 'cut', e.className.split(' ')[0] + ': ' + e.textContent, e.scrollWidth - e.clientWidth); };
for (let i = 0; i < 300 && !document.querySelector('.nav-item'); i++) await wait(50);
const ops = [...document.querySelectorAll('.nav-item[data-op]')].map((b) => [b.dataset.mod, b.dataset.op]);
const [part, of] = globalThis.PART ?? [0, 1];
for (const [n, [mod, op]] of ops.entries()) {
  if (n % of !== part) continue;
  await lang('en');
  document.querySelector(`.nav-item[data-mod="${mod}"][data-op="${op}"]`).click(); await wait(20);
  document.querySelector('.seg-btn')?.click(); await wait(10);
  for (const p of [0, 0.15, 0.35, 0.55, 0.75, 0.93, 1]) {
    set(document.querySelector('.playback input[type=range]'), String(p * 1000)); await wait(0);
    const en = measure(); await lang('tr'); const tr = measure(); cut(mod + '/' + op); await lang('en');
    if (!p) seen.ops++; seen.texts += en.t.length; seen.changed += en.t.filter((x, i) => x.s !== tr.t[i]?.s).length;
    if (en.t.length !== tr.t.length) { note(mod + '/' + op, 'count', `${en.t.length} ${tr.t.length}`, 1); continue; }
    tr.over.forEach((o, i) => { if (o > 1 && o > en.over[i] + 1) note(mod + '/' + op, 'out', tr.t[i].s, o); });
    for (const [k, w] of tr.hit) { const [i, j] = k.split(','); const was = en.hit.get(k) ?? -3; if (w > was + 2) note(mod + '/' + op, 'hit', tr.t[i].s + ' × ' + tr.t[j].s, w); }
  }
}
note('all', 'sum', document.documentElement.lang + ' ' + seen.ops + ' operations, ' + seen.texts + ' texts, ' + seen.changed + ' translated', 0);
return JSON.stringify([...found.values()]);
