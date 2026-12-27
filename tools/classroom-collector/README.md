# OpenDGBL-Kit Zero-Dependency LAN Classroom Collector

Many K-12 and university computer labs enforce hardware **reboot cards** (Deep Freeze / instant-restore disks) that wipe browser IndexedDB immediately when lab machines restart. This zero-dependency Node.js collector runs on the **teacher's laptop** over classroom Wi-Fi or LAN, streaming pseudonymized `SyncBatchPayload` batches to disk in real time while preserving full local-first offline resilience.

- **Zero npm dependencies**: uses only Node built-ins (`node:http`, `node:fs`, `node:path`, `node:crypto`).
- **Idempotent ingestion**: deduplicates retried events by `eventId` and atomically writes per-session JSON files plus an Inspector-ready merged `sessions_export.json`.
- **Classroom token auth**: requires `X-OpenDGBL-Token` (constant-time verified) on `/api/v1/ingest` and `/api/v1/export`.

## 1. One-Command Teacher Startup

```bash
# From repository root (generates a random token if --token is omitted):
pnpm run collector -- --port 8787 --out-dir ./collected-sessions --token room402-secret

# Or directly with Node 20+:
node tools/classroom-collector/server.mjs --port 8787 --out-dir ./collected-sessions
```

## 2. Wire Browser Clients via `createHttpSyncTransport`

```ts
import {
  createHttpSyncTransport,
  createLocalStorageSyncStateStore,
  IndexedDBStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
} from '@opendgbl/core';

const client = OpenDGBLClient.init({
  studyId: 'classroom-2026',
  subjectSalt: 'private-classroom-salt',
  pseudonymization: 'sha256',
  gameId: 'photon-lab',
  gameVersion: '0.5.0',
  schemaVersion: SCHEMA_VERSION,
  arms: ['control', 'static_hint', 'llm_adaptive'],
  storage: new IndexedDBStorageAdapter(),
  syncTransport: createHttpSyncTransport({
    endpoint: 'http://192.168.1.10:8787/api/v1/ingest', // teacher laptop LAN IP
    classroomToken: 'room402-secret',
    keepalive: true,
  }),
  syncStateStore: createLocalStorageSyncStateStore('opendgbl_sync_v1', { maxTrackedIds: 10000 }),
  syncMaxRetries: 2,
});

await client.rehydrateSyncQueue();
const detachLifecycle = client.attachBrowserLifecycleHandlers();
```

## 3. Endpoints & Inspector Import

| Method & Path | Auth (`X-OpenDGBL-Token`) | Purpose |
| :--- | :---: | :--- |
| `GET /api/v1/health` | Public | Verify connectivity and live `{ sessions, events }` totals |
| `POST /api/v1/ingest` | Required | Idempotently merge `{ session, events }` batches to disk |
| `GET /api/v1/export` | Required | Download all collected `SessionRecord[]` as JSON |

After class, open `collected-sessions/sessions_export.json` directly inside `apps/inspector` (**Batch Import JSON(s)**) to run RCT integrity auditing, qualitative ICR coding, and export anonymized research bundles.

## 4. Automated Verification

```bash
node --test tools/classroom-collector/collector.test.mjs
```
