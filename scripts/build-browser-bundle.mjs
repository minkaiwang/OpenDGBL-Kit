/**
 * Builds the zero-build single-file browser IIFE bundles in `dist-browser/`:
 *   - dist-browser/opendgbl-kit.global.js      (readable IIFE + sourcemap)
 *   - dist-browser/opendgbl-kit.global.min.js  (minified IIFE + sourcemap)
 *
 * Exposes `window.OpenDGBLKit` containing @opendgbl/core + @opendgbl/scaffold + @opendgbl/exporters
 * with zero external runtime dependencies, then verifies execution inside a clean Node `vm` sandbox.
 */
import { readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { build } from 'tsup';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const outDir = resolve(rootDir, 'dist-browser');
const entryFile = resolve(__dirname, 'browser-entry.ts');

async function buildBundles() {
  rmSync(outDir, { recursive: true, force: true });

  // 1. Readable IIFE bundle
  await build({
    entry: { 'opendgbl-kit': entryFile },
    outDir,
    format: ['iife'],
    globalName: 'OpenDGBLKit',
    target: 'es2022',
    platform: 'browser',
    bundle: true,
    minify: false,
    sourcemap: true,
    clean: false,
    dts: false,
    splitting: false,
    silent: true,
  });

  // 2. Minified IIFE bundle (emit to temp prefix then rename to .global.min.js)
  await build({
    entry: { 'opendgbl-kit-min': entryFile },
    outDir,
    format: ['iife'],
    globalName: 'OpenDGBLKit',
    target: 'es2022',
    platform: 'browser',
    bundle: true,
    minify: true,
    sourcemap: true,
    clean: false,
    dts: false,
    splitting: false,
    silent: true,
  });

  renameSync(
    resolve(outDir, 'opendgbl-kit-min.global.js'),
    resolve(outDir, 'opendgbl-kit.global.min.js'),
  );
  renameSync(
    resolve(outDir, 'opendgbl-kit-min.global.js.map'),
    resolve(outDir, 'opendgbl-kit.global.min.js.map'),
  );
}

async function smokeTestBundle(minBundlePath) {
  const code = readFileSync(minBundlePath, 'utf8');
  const windowObj = {};
  const sandbox = {
    window: windowObj,
    self: windowObj,
    globalThis: windowObj,
    crypto: globalThis.crypto,
    TextEncoder: globalThis.TextEncoder,
    TextDecoder: globalThis.TextDecoder,
    URL: globalThis.URL,
    Blob: globalThis.Blob,
    AbortController: globalThis.AbortController,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'opendgbl-kit.global.min.js' });

  const kit = sandbox.OpenDGBLKit ?? windowObj.OpenDGBLKit;
  if (!kit) {
    throw new Error('Smoke test failed: window.OpenDGBLKit was not defined by IIFE bundle.');
  }

  for (const sym of [
    'OPENDGBL_KIT_VERSION',
    'OpenDGBLClient',
    'MemoryStorageAdapter',
    'IndexedDBStorageAdapter',
    'generateBalancedRoster',
    'pseudonymizeSubjectSha256',
    'createScaffoldEngine',
    'createSpoilerGuardrail',
    'MockLLMProvider',
    'computeFidelitySummary',
    'exportAnonymizedBundle',
    'exportOpenGameDataTSV',
  ]) {
    if (!(sym in kit)) {
      throw new Error(`Smoke test failed: missing export OpenDGBLKit.${sym}`);
    }
  }

  // Execute a quick end-to-end flow inside the sandboxed IIFE global
  const storage = new kit.MemoryStorageAdapter();
  const roster = kit.generateBalancedRoster({
    studyId: 'iife-smoke',
    arms: ['control', 'static_hint', 'llm_adaptive'],
    count: 3,
  });
  const client = kit.OpenDGBLClient.init({
    studyId: 'iife-smoke',
    subjectSalt: 'iife-salt',
    gameId: 'single-html-game',
    gameVersion: '0.2.0',
    schemaVersion: kit.SCHEMA_VERSION,
    arms: ['control', 'static_hint', 'llm_adaptive'],
    roster: roster.lookup,
    storage,
  });
  await client.startSession({ subjectSeed: 'P01' });
  await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_1' });
  await client.endSession();
  const bundle = kit.exportAnonymizedBundle(await storage.listSessionRecords('iife-smoke'), {
    rePseudonymizeOnExport: 'sequential',
  });
  if (bundle.manifest.sessionCount !== 1 || !bundle.exports.openGameDataTsv.includes('P001')) {
    throw new Error('Smoke test failed: unexpected bundle output from IIFE global.');
  }
}

async function main() {
  await buildBundles();

  const readablePath = resolve(outDir, 'opendgbl-kit.global.js');
  const minPath = resolve(outDir, 'opendgbl-kit.global.min.js');
  await smokeTestBundle(minPath);

  const readableBytes = statSync(readablePath).size;
  const minBuf = readFileSync(minPath);
  const minBytes = minBuf.length;
  const minGzipBytes = gzipSync(minBuf).length;

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        smokeTest: 'PASSED',
        files: {
          'opendgbl-kit.global.js': { bytes: readableBytes, kb: Number((readableBytes / 1024).toFixed(2)) },
          'opendgbl-kit.global.min.js': {
            bytes: minBytes,
            kb: Number((minBytes / 1024).toFixed(2)),
            gzipBytes: minGzipBytes,
            gzipKb: Number((minGzipBytes / 1024).toFixed(2)),
          },
        },
      },
      null,
      2,
    ),
  );
}

void main();
