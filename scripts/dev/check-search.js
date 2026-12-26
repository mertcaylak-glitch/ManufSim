// The search box and the protection against errors, used like a person would; run in the page with drive-ui.mjs or webkit-run.
//   [{ "open": "" }, { "file": "scripts/dev/check-search.js", "to": "search.json" }]
// Breaks a function of Math for a moment, so that a drawing, a panel or a whole operation fails, and looks at what is left.
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (f, what) => { for (let i = 0; i < 300; i++) { const x = f(); if (x) return x; await wait(20); } throw new Error('missing: ' + what); };
const $ = (s, e = document) => e.querySelector(s);
const $$ = (s, e = document) => [...e.querySelectorAll(s)];
const set = (el, x) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, x); el.dispatchEvent(new Event('input', { bubbles: true })); };
const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const bad = []; const seen = {}; let checks = 0;
const is = (what, ok, more = '') => { checks++; if (!ok) bad.push(`${what} ${more}`.trim()); };
await until(() => $('.nav-item'), 'menu');
const turkish = document.documentElement.lang === 'tr';
const field = $('.nav-search input');
const names = () => $$('.nav-results .nav-item').map((e) => e.firstChild.textContent);
const title = () => $('#stage-h').lastChild.textContent;
const press = (name) => $$('button').find((b) => b.textContent.trim() === name)?.click();

// typing, arrows, Enter, Escape
const ops = $$('.nav-ops .nav-item').length;
set(field, turkish ? 'dokum' : 'casting'); await wait(30);
is('headings give way to results', $$('.nav-head').length === 0 && names().length > 8, names().length);
seen.casting = names();
is('its own category comes first', $('.nav-results .nav-item').dataset.mod === 'casting', names()[0]);
set(field, 'slm'); await wait(30); seen.slm = names();
is('SLM', names().some((n) => /LPBF/.test(n)), names().join());
key(field, 'Enter'); await wait(60);
is('Enter opens the first', title() === names()[0], `${title()} / ${names()[0]}`);
is('it is marked', $('.nav-results .active')?.getAttribute('aria-selected') === 'true');
set(field, turkish ? 'freze' : 'milling'); await wait(30); seen.milling = names();
key(field, 'ArrowDown'); await wait(20); key(field, 'ArrowDown'); await wait(20);
is('two steps down', $$('.nav-results .nav-item')[2]?.classList.contains('at'));
is('the field names the row', $('#' + CSS.escape(field.getAttribute('aria-activedescendant') ?? 'x')) === $('.nav-results .at'));
key(field, 'ArrowUp'); await wait(20); key(field, 'Enter'); await wait(60);
is('Enter opens the second', title() === names()[1], `${title()} / ${names()[1]}`);
key(field, 'ArrowUp'); await wait(20); key(field, 'ArrowUp'); await wait(20);
is('up from the first goes to the last', $('.nav-results .at') === $$('.nav-results .nav-item').at(-1));
const at = $('.nav-results .at').getBoundingClientRect(), box = $('.sidebar').getBoundingClientRect();
is('the row is in view', at.top >= box.top && at.bottom <= box.bottom + 1, `${at.top}–${at.bottom} in ${box.top}–${box.bottom}`);
$$('.nav-results .nav-item')[3].click(); await wait(60);
is('a click opens', title() === names()[3], title());
key(field, 'Escape'); await wait(30);
is('Escape brings the headings back', field.value === '' && $$('.nav-head').length > 0 && $$('.nav-ops .nav-item').length === ops);
set(field, 'qqqq'); await wait(30);
is('nothing found', $('.nav-none') && !$('.nav-results')); key(field, 'Enter'); await wait(20);
$('.nav-clear').click(); await wait(30);
is('the cross clears', field.value === '' && document.activeElement === field);

// errors: `name` of Math throws while `on` runs
const broken = async (name, on) => { const f = Math[name]; Math[name] = () => { throw new Error('test: Math.' + name); }; try { await on(); await wait(80); } finally { Math[name] = f; } };
const slider = () => $('.playback input[type=range]');
const results = () => $('.results .outputs')?.textContent;
const operation = async (mod, op) => { $(`.nav-item[data-mod="${mod}"][data-op="${op}"]`).click(); await wait(60); };
const FUNCTIONS = ['sin', 'cos', 'hypot', 'atan2', 'floor', 'round', 'ceil', 'sqrt', 'tan', 'abs', 'max', 'min'];
for (const [mod, op, view] of [['forging', 'open_cyl', '2D Section'], ['machining', 'turning', '2D Section'], ['additive', 'sla', '2D Section'], ['forging', 'open_cyl', '3D View']]) {
  await operation(mod, op);
  press(turkish ? { '2D Section': '2B kesit', '3D View': '3B görünüş' }[view] : view);
  if (view === '3D View') await until(() => $('.view canvas'), '3D view');
  await wait(60);
  const before = results(); let hit;
  for (const f of FUNCTIONS) {
    await broken(f, () => set(slider(), slider().value === '300' ? '310' : '300'));
    if ($('.view .failed')) { hit = f; break; }
    if (!slider()) { bad.push(`${mod}/${op}: Math.${f} takes the whole operation away`); break; }
  }
  const name = `${mod}/${op} ${view}`;
  if (!slider()) continue;
  is(name + ': the drawing fails alone', hit && $('.inputs form') && $('.playback') && results() === before, hit);
  seen[name] = [hit, $('.view .failed')?.innerText.replace(/\n+/g, ' | ')];
  $('.view .failed button')?.click(); await wait(60);
  is(name + ': "Try again"', !$('.failed') && $('.view svg, .view canvas'));
  await broken(hit, () => set(slider(), '500')); is(name + ': fails again', $('.view .failed'));
  set(slider(), '600'); await wait(60);
  is(name + ': the slider brings it back', !$('.failed') && $('.view svg, .view canvas'));
}

// while it runs: the clock stops where the drawing failed, and goes on afterwards
press(turkish ? '2B kesit' : '2D Section'); await wait(40);
// a browser without a window draws few frames: wait for what should happen, not for a time
const run = () => $('.playback button').click();
const moves = (from) => until(() => slider().value !== from, 'a frame of the animation');
run(); await moves(slider().value);
await broken('sin', () => until(() => $('.view .failed'), 'the error while it runs'));
const stopped = slider().value; await wait(400);
is('the clock stops at an error', slider().value === stopped, `${stopped} ${slider().value}`);
run(); await moves(stopped); await until(() => !$('.view .failed'), 'the drawing after the error');
is('and goes on', Number(slider().value) > Number(stopped), `${stopped} ${slider().value}`);
set(slider(), '500'); await wait(60);

// the panel below: a formula cannot be drawn
$$('[role=tab]').find((b) => /^(About|Yöntem|İşlem|Bu )/.test(b.textContent))?.click(); await wait(400);
const split = String.prototype.split;
String.prototype.split = function (...a) { if (this.includes('\\frac')) throw new Error('test: formula'); return split.apply(this, a); };
const replace = String.prototype.replace;
String.prototype.replace = function (...a) { if (this.includes('\\frac')) throw new Error('test: formula'); return replace.apply(this, a); };
try { $$('[role=tab]').find((b) => /^(Step|Adım)/.test(b.textContent)).click(); await wait(60); } finally { String.prototype.split = split; String.prototype.replace = replace; }
seen.panel = $('.details .failed')?.innerText.replace(/\n+/g, ' | ') ?? 'the solution was drawn all the same';
is('the drawing stays when the panel fails', $('.view svg') && !$('.view .failed'));
$('.details .failed button')?.click(); await wait(60);
is('the solution is back', $$('.details .steps li').length > 0);

// the whole operation: its list of inputs cannot be read
press(turkish ? '2B kesit' : '2D Section'); await wait(40);
let armed = true;
const filter = Array.prototype.filter;
Array.prototype.filter = function (...a) { if (armed && this[0]?.kind === 'select') throw new Error('test: inputs'); return filter.apply(this, a); };
try {
  await operation('rolling', 'flat_2high');
  is('the operation fails alone', $('.main .failed') && !$('.shell') && $$('.nav-item').length > 200 && $('.nav-search'));
  seen.operation = $('.main .failed')?.innerText.replace(/\n+/g, ' | ');
} finally { armed = false; Array.prototype.filter = filter; }
await operation('extrusion', 'direct'); is('another operation works', !$('.failed') && $('.view svg'));
Array.prototype.filter = function (...a) { if (this[0]?.kind === 'select') throw new Error('test: inputs'); return filter.apply(this, a); };
try { await operation('rolling', 'flat_2high'); is('fails again', $('.main .failed')); } finally { Array.prototype.filter = filter; }
localStorage.setItem('manufsim:v2:module:rolling', '{"values":{"h0":77}}');
$$('.failed button')[1].click(); await wait(80);
is('"Reset the inputs" opens it with the default values', !$('.failed') && $('.view svg') && !/77/.test(localStorage.getItem('manufsim:v2:module:rolling')));
return JSON.stringify({ checks, bad, seen }, null, 1);
