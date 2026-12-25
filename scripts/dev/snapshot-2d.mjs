// Fingerprints of the 2D drawings, to prove that a refactoring changed nothing.
//   node scripts/dev/snapshot-2d.mjs save|check <file.json> <module>...
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
process.chdir(ROOT);
const { createServer } = await import('vite');
const react = (await import('@vitejs/plugin-react')).default;
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const [mode, file, ...ids] = process.argv.slice(2);
const s = await createServer({ root: ROOT, configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, cacheDir: `node_modules/.vite-dev/${process.pid}` });
const { PROCESS_MODULES } = await s.ssrLoadModule('/src/processes/registry.ts');
const { defaultValues } = await s.ssrLoadModule('/src/core/values.ts');
const { getMaterial } = await s.ssrLoadModule('/src/materials/materials.ts');
const out = {};
for (const mod of PROCESS_MODULES.filter((m) => ids.includes(m.id))) {
  const m = getMaterial(mod.defaultMaterial ?? 'al1100o');
  const sel = mod.inputs.find((f) => f.kind === 'select');
  for (const o of sel.options) {
    const base = { ...defaultValues(mod.inputs), [sel.key]: o.value };
    const cases = [base, ...mod.inputs.filter((f) => f.kind === 'number' && (f.showIf?.(base) ?? true)).flatMap((f) => [f.min, f.max].filter((x) => x !== undefined).map((x) => ({ ...base, [f.key]: x })))];
    for (const v of cases) {
      const r = mod.compute(v, m);
      if (!r.ok) continue;
      for (const p of [0, 0.07, 0.3, 0.5, 0.8, 1]) {
        const html = renderToStaticMarkup(React.createElement(mod.View, { values: v, material: m, progress: p, result: r }));
        out[`${mod.id}/${o.value}/${JSON.stringify(Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== base[k])))}@${p}`] = createHash('sha1').update(html).digest('hex').slice(0, 12);
      }
    }
  }
}
await s.close();
if (mode === 'save') { writeFileSync(file, JSON.stringify(out)); console.log(`${Object.keys(out).length} drawings saved`); }
else {
  const old = JSON.parse(readFileSync(file, 'utf8'));
  // only the modules that were asked for, so that several checks can run side by side
  const keys = Object.keys(old).filter((k) => ids.includes(k.split('/')[0]));
  const diff = keys.filter((k) => old[k] !== out[k]);
  console.log(diff.length ? `${diff.length} of ${keys.length} drawings differ:\n${diff.slice(0, Number(process.env.SHOW || 12)).join('\n')}` : `all ${keys.length} drawings identical`);
  process.exitCode = diff.length ? 1 : 0;
}
process.exit();
