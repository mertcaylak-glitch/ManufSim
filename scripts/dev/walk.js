// For webkit-run: opens every operation from the side menu and moves the 2D drawing from start to end (PART of OF for parallel runs).
const PART = 0, OF = 3;
const ch = new MessageChannel(); const q = [];
ch.port1.onmessage = () => q.shift()?.(); const soon = (f) => { q.push(f); ch.port2.postMessage(0); };
const slow = window.setTimeout.bind(window);
window.setTimeout = (f, d = 0, ...r) => (d < 20 ? (soon(() => f(...r)), 0) : slow(f, d, ...r));
const sleep = (ms) => new Promise((r) => { const a = performance.now(); const step = () => (performance.now() - a >= ms ? r() : soon(step)); step(); });
for (let i = 0; i < 400 && !document.querySelector('.nav-item[data-op]'); i++) await sleep(50); // a busy computer opens the page late
await sleep(200);
const set = (el, v) => { const p = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p, 'value').set.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); };
const rows = []; let bad = [], n = 0, variants = 0;
const ops = [...document.querySelectorAll('.nav-item[data-op]')].map((b) => [b.dataset.mod, b.dataset.op, b.textContent]);
const ids = [...new Set(ops.map((o) => o[0]))]; const count = ids.length;
if (!count) return { bad: 'the side menu did not open, nothing was checked' };
for (let i = PART; i < count; i += OF) {
  const name = ids[i];
  for (const [mod, v, title] of ops.filter((o) => o[0] === name)) {
    document.querySelector(`.nav-item[data-mod="${mod}"][data-op="${v}"]`).click(); await sleep(20);
    [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '2D Section')?.click(); await sleep(5);
    if (!document.querySelector('#stage-h').textContent.endsWith(title)) bad.push(`${name}/${v}: wrong title`);
    if (document.querySelectorAll('[aria-current=page]').length !== 1) bad.push(`${name}/${v}: menu mark`);
    if (document.querySelector('.inputs form') && !document.querySelector('.inputs .fold')) bad.push(`${name}/${v}: empty inputs`);
    variants++;
    let worst = 0, sum = 0, k = 0;
    const r = document.querySelector('.playback input[type=range]');
    if (!r) { bad.push(name + '/' + v + ': no slider'); continue; }
    for (let s = 0; s <= 20; s++) {
      const a = performance.now();
      set(r, String(s * 50)); const svg = document.querySelector('.sheet svg'); svg?.getBoundingClientRect(); svg?.getBBox?.();
      const d = performance.now() - a; if (s > 1) { worst = Math.max(worst, d); sum += d; k++; }
      await new Promise(soon); n++;
      if (s % 5 === 0) { const h = svg?.innerHTML ?? ''; if (!svg || /NaN|undefined|Infinity/.test(h)) bad.push(`${name}/${v}@${s / 20}: ${svg ? 'NaN' : 'no drawing'}`); }
    }
    rows.push([sum / k, worst, name + '/' + v]);
  }
}
rows.sort((a, b) => b[0] - a[0]);
return { modules: count, variants, frames: n, mean: (rows.reduce((s, r) => s + r[0], 0) / rows.length).toFixed(1) + ' ms', slowest: rows.slice(0, 6).map((r) => `${r[2]} ${r[0].toFixed(1)} (max ${r[1].toFixed(0)})`).join(' | '), bad: bad.slice(0, 10).join('; ') || 'none', errors: window.__errors.join('|').slice(0, 600) || 'none' };
