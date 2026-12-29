// For webkit-run: opens the 3D view of every operation that has one and moves it from start to end (PART of OF for parallel
// runs, ONLY = module ids separated by commas). Time per frame = building the scene, updating the meshes and drawing.
const PART = 0, OF = 1, ONLY = '';
const ch = new MessageChannel(); const q = [];
ch.port1.onmessage = () => q.shift()?.(); const soon = (f) => { q.push(f); ch.port2.postMessage(0); };
const sleep = (ms) => new Promise((r) => { const a = performance.now(); const step = () => (performance.now() - a >= ms ? r() : soon(step)); step(); });
let spent = 0;
const raf = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(); f(t); spent += performance.now() - a; });
for (let i = 0; i < 400 && !document.querySelector('.nav-item[data-op]'); i++) await sleep(50);
await sleep(200);
const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
const rows = []; const bad = []; let flat = 0;
const ops = [...document.querySelectorAll('.nav-item[data-op]')].map((b) => [b.dataset.mod, b.dataset.op]);
const ids = [...new Set(ops.map((o) => o[0]))].filter((id) => !ONLY || ONLY.split(',').includes(id));
if (!ids.length) return { bad: 'the side menu did not open, nothing was checked' };
for (let i = PART; i < ids.length; i += OF) for (const [mod, v] of ops.filter((o) => o[0] === ids[i])) {
  const at = `${mod}/${v}`;
  document.querySelector(`.nav-item[data-mod="${mod}"][data-op="${v}"]`).click(); await sleep(20);
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '3D View');
  if (!b || b.disabled) { flat++; continue; }
  b.click();
  for (let j = 0; j < 100 && !document.querySelector('canvas'); j++) await sleep(20);
  await sleep(60);
  if (!document.querySelector('canvas')) { bad.push(`${at}: no 3D picture`); continue; }
  const r = document.querySelector('.playback input[type=range]');
  if (!r) { bad.push(`${at}: no slider`); continue; }
  let worst = 0, sum = 0, n = 0;
  for (let s = 0; s <= 20; s++) {
    spent = 0; const a = performance.now();
    set(r, String(s * 50));
    const d = performance.now() - a; await sleep(30);
    if (s > 1) { worst = Math.max(worst, d + spent); sum += d + spent; n++; }
  }
  rows.push([sum / n, worst, at]);
}
rows.sort((a, b) => b[0] - a[0]);
return { views3d: rows.length, flat, mean: (rows.reduce((s, r) => s + r[0], 0) / rows.length).toFixed(1) + ' ms', slowest: rows.slice(0, 8).map((r) => `${r[2]} ${r[0].toFixed(1)} (max ${r[1].toFixed(0)})`).join(' | '), bad: bad.slice(0, 10).join('; ') || 'none', errors: window.__errors.join('|').slice(0, 600) || 'none' };
