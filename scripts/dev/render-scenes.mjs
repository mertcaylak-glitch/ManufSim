// node scripts/dev/render-scenes.mjs <outdir> <theme> <progressCSV> <cols> <module[:value]>...   -> contact sheets per module
import { pathToFileURL } from 'node:url';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// the project this script lives in (also inside a git worktree)
const ROOT = process.env.ROOT || fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
process.chdir(ROOT);
const { createServer } = await import(pathToFileURL(ROOT + '/node_modules/vite/dist/node/index.js').href);
const [out, theme, pcsv, colsS, ...specs] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const ps = pcsv.split(',').map(Number);
const strainPlugin = { name: 'strain', enforce: 'pre', transform: (code, id) => (process.env.STRAIN && /processes\/.*\.tsx$/.test(id) ? code.replace(/useState\(false\)/g, 'useState(true)') : undefined) };
const server = await createServer({ plugins: [strainPlugin], server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, cacheDir: `node_modules/.vite-dev/${process.pid}` });
const load = (p) => server.ssrLoadModule(p);
const { setLang, setScope } = await load('/src/i18n/index.ts');
if (process.env.UI_LANG) await setLang(process.env.UI_LANG);
const { getMaterial } = await load('/src/materials/materials.ts');
const { defaultValues } = await load('/src/core/values.ts');
const { renderToStaticMarkup } = (await import(pathToFileURL(ROOT + '/node_modules/react-dom/server.node.js').href)).default;
const React = (await import(pathToFileURL(ROOT + '/node_modules/react/index.js').href)).default;
const { TechDefs } = await load('/src/components/svg/TechDefs.tsx').catch(() => ({}));
const defs = TechDefs ? renderToStaticMarkup(React.createElement(TechDefs)) : '';
const css = readFileSync(ROOT + '/src/styles.css', 'utf8');
const CW = Number(process.env.CW || 620);
for (const spec of specs) {
  const [id, only, extra] = spec.split(':');
  const { existsSync } = await import('node:fs');
  const f = ['index.tsx', 'index.ts'].map((x) => `/src/processes/${id.endsWith("defects") ? "defects" : id}/${x}`).find((x) => existsSync(ROOT + x));
  setScope(id);
  const mod = Object.values(await load(f)).find((m) => m && m.id === id && m.View);
  const sel = mod.inputs.find((f) => f.kind === 'select');
  const opts = sel ? sel.options.map((o) => o.value).filter((o) => !only || only.split('+').includes(o)) : [''];
  const cells = [];
  for (const o of opts) {
    const v = { ...defaultValues(mod.inputs), ...(sel ? { [sel.key]: o } : {}), ...(extra ? JSON.parse(Buffer.from(extra, 'base64').toString()) : {}) };
    const m = getMaterial(process.env.MAT || mod.defaultMaterial || 'al1100o');
    const r = mod.compute(v, m);
    for (const p of ps) cells.push(`<div class="c"><h6>${id} / ${o} @${p}${r.ok ? '' : ' NOT OK'}</h6><div class="view">${renderToStaticMarkup(React.createElement(mod.View, { values: v, material: m, progress: p, result: r }), { identifierPrefix: 'c' + cells.length + 'x' })}</div></div>`);
  }
  const cols = Number(colsS);
  const per = Number(process.env.PER || cols * 4);
  for (let i = 0; i < cells.length; i += per) {
    const part = cells.slice(i, i + per);
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="${theme}"><style>${css}
    body{margin:0;width:${cols * CW}px}.g{display:grid;grid-template-columns:repeat(${cols},${CW}px)}.c{padding:6px}h6{margin:0 0 2px;font-size:13px}${process.env.NOHUD ? '.view-hud,.colorbar{display:none}' : ''}</style></head><body>${defs}<div class="g">${part.join('')}</div></body></html>`;
    const name = `${id}${only ? '-' + only.replace(/\+/g, '_') : ''}${process.env.TAG || ''}-${i / per}`;
    writeFileSync(`${out}/${name}.html`, html);
    const rows = Math.ceil(part.length / cols);
    const H = Number(process.env.CH || Math.round(CW * 0.72));
    execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${out}/.chrome-${process.pid}`, `--window-size=${cols * CW},${rows * H}`, `--force-device-scale-factor=${process.env.DSF || 1}`, `--screenshot=${out}/${name}.png`, `file://${out}/${name}.html`], { stdio: 'ignore', timeout: 60000 });
    console.log(`${out}/${name}.png`);
  }
}
await server.close();
process.exit(0);
