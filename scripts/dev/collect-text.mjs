// node scripts/dev/collect-text.mjs <out.json> [module...]
// Every text the app can show, module by module: {kind, key} with the numbers of a text replaced by "#" (see src/i18n).
import { pathToFileURL, fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
process.chdir(ROOT);
const { createServer } = await import(pathToFileURL(ROOT + '/node_modules/vite/dist/node/index.js').href);
const [out, ...only] = process.argv.slice(2);
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, cacheDir: `node_modules/.vite-dev/${process.pid}` });
const { collectModule, collectShared } = await server.ssrLoadModule('/src/i18n/collect.tsx');
const { PROCESS_MODULES } = await server.ssrLoadModule('/src/processes/registry.ts');
const all = {};
if (!only.length) all.shared = [...collectShared()].map(([k, kind]) => [kind, k]);
for (const m of PROCESS_MODULES) {
  if (only.length && !only.includes(m.id)) continue;
  const t = Date.now();
  all[m.id] = [...collectModule(m)].map(([k, kind]) => [kind, k]);
  console.log(m.id, all[m.id].length, `${Date.now() - t} ms`);
}
writeFileSync(out, JSON.stringify(all, null, 1));
await server.close();
process.exit(0);
