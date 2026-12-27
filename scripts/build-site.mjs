/**
 * Builds the unified same-origin static bundle in `dist-site/`:
 *   - dist-site/index.html        (landing hub)
 *   - dist-site/demo/             (@opendgbl/microgame-demo)
 *   - dist-site/inspector/        (@opendgbl/inspector)
 *
 * Hosting both apps under one origin lets them share browser IndexedDB (`opendgbl_kit_v1`)
 * seamlessly on GitHub Pages or any local static file server.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const outDir = resolve(rootDir, 'dist-site');

function normalizePrefix(raw) {
  if (!raw || raw.trim() === '' || raw.trim() === './') {
    return null;
  }
  const trimmed = raw.trim();
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function runPnpm(args, extraEnv = {}) {
  const isWin = process.platform === 'win32';
  const result = isWin
    ? spawnSync(`pnpm ${args.join(' ')}`, {
        cwd: rootDir,
        stdio: 'inherit',
        shell: true,
        env: { ...process.env, ...extraEnv },
      })
    : spawnSync('pnpm', args, {
        cwd: rootDir,
        stdio: 'inherit',
        env: { ...process.env, ...extraEnv },
      });
  if (result.status !== 0) {
    throw new Error(`Command "pnpm ${args.join(' ')}" exited with code ${result.status ?? 'null'}`);
  }
}

const prefix = normalizePrefix(process.env.SITE_BASE_PATH);
const demoBase = prefix ? `${prefix}demo/` : './';
const inspectorBase = prefix ? `${prefix}inspector/` : './';

runPnpm(['--filter', '@opendgbl/microgame-demo', 'build'], { VITE_BASE_PATH: demoBase });
runPnpm(['--filter', '@opendgbl/inspector', 'build'], { VITE_BASE_PATH: inspectorBase });

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

cpSync(resolve(rootDir, 'site', 'index.html'), resolve(outDir, 'index.html'));
cpSync(resolve(rootDir, 'examples', 'microgame-demo', 'dist'), resolve(outDir, 'demo'), {
  recursive: true,
});
cpSync(resolve(rootDir, 'apps', 'inspector', 'dist'), resolve(outDir, 'inspector'), {
  recursive: true,
});
const browserDistDir = resolve(rootDir, 'dist-browser');
if (!existsSync(resolve(browserDistDir, 'opendgbl-kit.global.min.js'))) {
  runPnpm(['run', 'build:browser']);
}
cpSync(
  resolve(browserDistDir, 'opendgbl-kit.global.js'),
  resolve(outDir, 'opendgbl-kit.global.js'),
);
cpSync(
  resolve(browserDistDir, 'opendgbl-kit.global.min.js'),
  resolve(outDir, 'opendgbl-kit.global.min.js'),
);
writeFileSync(resolve(outDir, '.nojekyll'), '', 'utf8');

const requiredFiles = [
  resolve(outDir, 'index.html'),
  resolve(outDir, 'demo', 'index.html'),
  resolve(outDir, 'inspector', 'index.html'),
];
for (const file of requiredFiles) {
  if (!existsSync(file)) {
    throw new Error(`Expected site build artifact missing: ${file}`);
  }
}

console.log(
  `Unified same-origin static site built in dist-site/ (demo base: ${demoBase}, inspector base: ${inspectorBase}).`,
);
