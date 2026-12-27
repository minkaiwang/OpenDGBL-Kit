import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BODY_BYTES = 5 * 1024 * 1024; // 5 MiB per batch

function sanitizeFilename(raw) {
  const cleaned = String(raw).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 120) : 'session';
}

function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  renameSync(tmpPath, filePath);
}

function constantTimeEquals(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-OpenDGBL-Token');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        aborted = true;
        rejectPromise(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = JSON.parse(raw);
        resolvePromise(parsed);
      } catch {
        rejectPromise(Object.assign(new Error('Invalid JSON body'), { statusCode: 400 }));
      }
    });

    req.on('error', (err) => {
      if (!aborted) {
        aborted = true;
        rejectPromise(err);
      }
    });
  });
}

function mergeSessionContext(prev, next) {
  if (!prev) {
    return { ...next };
  }
  return {
    ...prev,
    ...next,
    endedAtIso: next.endedAtIso ?? prev.endedAtIso,
    metadata:
      prev.metadata || next.metadata
        ? { ...(prev.metadata ?? {}), ...(next.metadata ?? {}) }
        : undefined,
  };
}

/**
 * Creates a zero-dependency local-network OpenDGBL-Kit classroom collector HTTP server
 * using Node.js built-ins only (`node:http`, `node:fs`, `node:path`, `node:crypto`).
 */
export function createCollectorServer(options = {}) {
  const host = options.host ?? '0.0.0.0';
  const port = options.port !== undefined ? Number(options.port) : 8787;
  const outDir = resolve(options.outDir ?? './collected-sessions');
  const sessionsDir = join(outDir, 'sessions');
  const mergedExportPath = join(outDir, 'sessions_export.json');
  const token =
    typeof options.token === 'string' && options.token.trim().length > 0
      ? options.token.trim()
      : randomBytes(12).toString('hex');

  mkdirSync(sessionsDir, { recursive: true });

  /** @type {Map<string, { session: Record<string, unknown>, eventsById: Map<string, Record<string, unknown>> }>} */
  const store = new Map();

  // Rehydrate any pre-existing per-session JSON files on startup
  if (existsSync(sessionsDir)) {
    for (const entry of readdirSync(sessionsDir)) {
      if (!entry.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(readFileSync(join(sessionsDir, entry), 'utf8'));
        if (parsed?.session?.sessionId && Array.isArray(parsed.events)) {
          const map = new Map();
          for (const ev of parsed.events) {
            if (ev && typeof ev.eventId === 'string') {
              map.set(ev.eventId, ev);
            }
          }
          store.set(String(parsed.session.sessionId), {
            session: parsed.session,
            eventsById: map,
          });
        }
      } catch {
        // Ignore corrupted or unrelated JSON files in output folder
      }
    }
  }

  function buildSessionRecord(entry) {
    const events = Array.from(entry.eventsById.values()).sort(
      (a, b) => Number(a.seq ?? 0) - Number(b.seq ?? 0),
    );
    return {
      session: entry.session,
      events,
    };
  }

  function getRecords() {
    return Array.from(store.values())
      .map(buildSessionRecord)
      .sort((a, b) => {
        const subjCmp = String(a.session.subjectId ?? '').localeCompare(
          String(b.session.subjectId ?? ''),
        );
        return subjCmp !== 0
          ? subjCmp
          : String(a.session.sessionId ?? '').localeCompare(String(b.session.sessionId ?? ''));
      });
  }

  function getStats() {
    let events = 0;
    for (const entry of store.values()) {
      events += entry.eventsById.size;
    }
    return { sessions: store.size, events };
  }

  function persistSessionAndMerged(sessionId) {
    const entry = store.get(sessionId);
    if (!entry) return;
    const record = buildSessionRecord(entry);
    const sessionFile = join(sessionsDir, `${sanitizeFilename(sessionId)}.json`);
    writeJsonAtomic(sessionFile, record);
    writeJsonAtomic(mergedExportPath, getRecords());
  }

  function isAuthorized(req) {
    const headerVal = req.headers['x-opendgbl-token'];
    const supplied = Array.isArray(headerVal) ? headerVal[0] : headerVal;
    if (typeof supplied !== 'string' || supplied.length === 0) {
      return false;
    }
    return constantTimeEquals(supplied.trim(), token);
  }

  const server = createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const urlPath = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;

    if (method === 'OPTIONS') {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    if (method === 'GET' && urlPath === '/api/v1/health') {
      const stats = getStats();
      sendJson(res, 200, { ok: true, sessions: stats.sessions, events: stats.events });
      return;
    }

    if (method === 'GET' && urlPath === '/api/v1/export') {
      if (!isAuthorized(req)) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid or missing X-OpenDGBL-Token' });
        return;
      }
      sendJson(res, 200, getRecords());
      return;
    }

    if (method === 'POST' && urlPath === '/api/v1/ingest') {
      if (!isAuthorized(req)) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid or missing X-OpenDGBL-Token' });
        return;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const statusCode = err && typeof err.statusCode === 'number' ? err.statusCode : 400;
        sendJson(res, statusCode, { ok: false, error: err instanceof Error ? err.message : 'Bad request' });
        return;
      }

      if (
        !body ||
        typeof body !== 'object' ||
        !body.session ||
        typeof body.session !== 'object' ||
        typeof body.session.sessionId !== 'string' ||
        body.session.sessionId.trim().length === 0 ||
        !Array.isArray(body.events)
      ) {
        sendJson(res, 400, {
          ok: false,
          error: 'Expected SyncBatchPayload JSON: { session: { sessionId, ... }, events: [...] }',
        });
        return;
      }

      const sessionId = body.session.sessionId.trim();
      const existing = store.get(sessionId) ?? {
        session: null,
        eventsById: new Map(),
      };
      existing.session = mergeSessionContext(existing.session, body.session);

      let added = 0;
      let duplicatesSkipped = 0;
      for (const ev of body.events) {
        if (!ev || typeof ev !== 'object' || typeof ev.eventId !== 'string' || ev.eventId.length === 0) {
          continue;
        }
        if (existing.eventsById.has(ev.eventId)) {
          duplicatesSkipped += 1;
        } else {
          existing.eventsById.set(ev.eventId, ev);
          added += 1;
        }
      }

      store.set(sessionId, existing);
      persistSessionAndMerged(sessionId);

      sendJson(res, 200, {
        ok: true,
        sessionId,
        received: body.events.length,
        added,
        duplicatesSkipped,
        totalSessionEvents: existing.eventsById.size,
      });
      return;
    }

    sendJson(res, 404, { ok: false, error: `Not found: ${method} ${urlPath}` });
  });

  function start() {
    return new Promise((resolveStart, rejectStart) => {
      server.once('error', rejectStart);
      server.listen(port, host, () => {
        server.removeListener('error', rejectStart);
        const addr = server.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : port;
        resolveStart({ host, port: boundPort, token, outDir, mergedExportPath });
      });
    });
  }

  function close() {
    return new Promise((resolveClose) => {
      if (!server.listening) {
        resolveClose();
        return;
      }
      server.close(() => resolveClose());
    });
  }

  return {
    server,
    token,
    outDir,
    mergedExportPath,
    start,
    close,
    getRecords,
    getStats,
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--port' && argv[i + 1]) {
      args.port = Number(argv[++i]);
    } else if (token.startsWith('--port=')) {
      args.port = Number(token.slice('--port='.length));
    } else if (token === '--host' && argv[i + 1]) {
      args.host = argv[++i];
    } else if (token.startsWith('--host=')) {
      args.host = token.slice('--host='.length);
    } else if (token === '--out-dir' && argv[i + 1]) {
      args.outDir = argv[++i];
    } else if (token.startsWith('--out-dir=')) {
      args.outDir = token.slice('--out-dir='.length);
    } else if (token === '--token' && argv[i + 1]) {
      args.token = argv[++i];
    } else if (token.startsWith('--token=')) {
      args.token = token.slice('--token='.length);
    }
  }
  return args;
}

const isDirectExecution =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  const cli = parseCliArgs(process.argv.slice(2));
  const collector = createCollectorServer({
    host: cli.host ?? process.env.HOST ?? '0.0.0.0',
    port: cli.port ?? (process.env.PORT ? Number(process.env.PORT) : 8787),
    outDir: cli.outDir ?? process.env.OPENDGBL_COLLECTOR_OUT_DIR ?? './collected-sessions',
    token: cli.token ?? process.env.OPENDGBL_COLLECTOR_TOKEN,
  });

  collector.start().then((info) => {
    console.log(
      [
        'OpenDGBL-Kit LAN Classroom Collector (zero-dependency Node built-ins)',
        `  Listening : http://${info.host}:${info.port}`,
        `  Ingest    : POST /api/v1/ingest`,
        `  Export    : GET  /api/v1/export`,
        `  Health    : GET  /api/v1/health`,
        `  Token     : ${info.token}  (header: X-OpenDGBL-Token)`,
        `  Output    : ${info.outDir}`,
        `  Merged    : ${info.mergedExportPath}`,
      ].join('\n'),
    );
  });

  const shutdown = () => {
    collector.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
