import {
  detectPII,
  IndexedDBStorageAdapter,
  type PIIRedactionReport,
  type SessionRecord,
  type TimelineEvent,
} from '@opendgbl/core';
import { computeFidelitySummary, type FidelitySummary } from '@opendgbl/scaffold';
import {
  auditDatasetIntegrity,
  computeENAAdjacencyMatrix,
  exportAnonymizedBundle,
  exportCodingWorksheetCSV,
  exportLSASequence,
  mergeAdjudicatedCodes,
  type AnonymizedBundle,
  type DatasetIntegrityReport,
  type ENAAdjacencyResult,
  type LSAExportResult,
  type RePseudonymizationMode,
} from '@opendgbl/exporters';
import {
  buildClassroomRoster,
  generateClassroomDemoSessions,
  mergeSessionRecords,
  parseImportedSessionsJson,
} from './demo-data.js';
import {
  normalizeLSALag,
  renderENAContrastSvg,
  renderENANetworkSvg,
  renderIntegrityAuditMarkdown,
  renderIntegrityAuditView,
  resolveENAArmContrast,
  type LSALagOption,
} from './views.js';

type DetailTab = 'timeline' | 'pii' | 'lsa' | 'ena' | 'integrity';
type SPSSGranularityOption = 'session' | 'subject';

interface DerivedCache {
  fidelityKey: string;
  fidelity: FidelitySummary | null;
  rawPiiKey: string;
  rawPii: PIIRedactionReport | null;
  bundleKey: string;
  bundle: AnonymizedBundle | null;
  lsaKey: string;
  lsa: LSAExportResult | null;
  enaKey: string;
  ena: ENAAdjacencyResult | null;
  integrityKey: string;
  integrity: DatasetIntegrityReport | null;
}

interface InspectorState {
  sessions: SessionRecord[];
  dataVersion: number;
  selectedSessionId: string | null;
  armFilter: string;
  activeTab: DetailTab;
  lsaLag: LSALagOption;
  lsaCollapseDuplicates: boolean;
  enaSelectedArm: string;
  enaContrastArmA: string;
  enaContrastArmB: string;
  spssGranularity: SPSSGranularityOption;
  includeDelayedFollowUp: boolean;
  rePseudonymizeMode: RePseudonymizationMode;
  rosterStudyId: string;
  rosterCount: number;
  rosterPrefix: string;
  rosterPreview: string;
  statusMessage: string;
  confirmClear: boolean;
  busy: boolean;
}

const storage = new IndexedDBStorageAdapter();

const cache: DerivedCache = {
  fidelityKey: '',
  fidelity: null,
  rawPiiKey: '',
  rawPii: null,
  bundleKey: '',
  bundle: null,
  lsaKey: '',
  lsa: null,
  enaKey: '',
  ena: null,
  integrityKey: '',
  integrity: null,
};

const state: InspectorState = {
  sessions: [],
  dataVersion: 0,
  selectedSessionId: null,
  armFilter: 'all',
  activeTab: 'timeline',
  lsaLag: 1,
  lsaCollapseDuplicates: false,
  enaSelectedArm: 'llm_adaptive',
  enaContrastArmA: 'llm_adaptive',
  enaContrastArmB: 'control',
  spssGranularity: 'session',
  includeDelayedFollowUp: false,
  rePseudonymizeMode: 'none',
  rosterStudyId: 'photon-lab-classroom-2026',
  rosterCount: 40,
  rosterPrefix: 'P',
  rosterPreview: '',
  statusMessage: '',
  confirmClear: false,
  busy: false,
};

function resetCaches(): void {
  cache.fidelityKey = '';
  cache.fidelity = null;
  cache.rawPiiKey = '';
  cache.rawPii = null;
  cache.bundleKey = '';
  cache.bundle = null;
  cache.lsaKey = '';
  cache.lsa = null;
  cache.enaKey = '';
  cache.ena = null;
  cache.integrityKey = '';
  cache.integrity = null;
}

function getFidelitySummary(): FidelitySummary {
  const key = String(state.dataVersion);
  if (cache.fidelityKey === key && cache.fidelity) {
    return cache.fidelity;
  }
  const allEvents = state.sessions.flatMap((s) => s.events);
  cache.fidelity = computeFidelitySummary(allEvents);
  cache.fidelityKey = key;
  return cache.fidelity;
}

function getRawPiiReport(): PIIRedactionReport {
  const key = String(state.dataVersion);
  if (cache.rawPiiKey === key && cache.rawPii) {
    return cache.rawPii;
  }
  cache.rawPii = detectPII(state.sessions);
  cache.rawPiiKey = key;
  return cache.rawPii;
}

function getBundle(): AnonymizedBundle | null {
  if (state.sessions.length === 0) {
    return null;
  }
  const key = `${state.dataVersion}|${state.rePseudonymizeMode}|${state.spssGranularity}|${state.lsaLag}|${state.lsaCollapseDuplicates}`;
  if (cache.bundleKey === key && cache.bundle) {
    return cache.bundle;
  }
  cache.bundle = exportAnonymizedBundle(state.sessions, {
    rePseudonymizeOnExport: state.rePseudonymizeMode,
    spssOptions: { granularity: state.spssGranularity },
    lsaOptions: {
      includeCategories: ['gameplay', 'scaffold'],
      lag: state.lsaLag,
      collapseConsecutiveDuplicates: state.lsaCollapseDuplicates,
    },
    enaOptions: { includeCategories: ['gameplay', 'scaffold'] },
  });
  cache.bundleKey = key;
  return cache.bundle;
}

function getLsaResult(): LSAExportResult | null {
  if (state.sessions.length === 0) {
    return null;
  }
  const key = `${state.dataVersion}|${state.lsaLag}|${state.lsaCollapseDuplicates}`;
  if (cache.lsaKey === key && cache.lsa) {
    return cache.lsa;
  }
  cache.lsa = exportLSASequence(state.sessions, {
    includeCategories: ['gameplay', 'scaffold'],
    lag: state.lsaLag,
    collapseConsecutiveDuplicates: state.lsaCollapseDuplicates,
  });
  cache.lsaKey = key;
  return cache.lsa;
}

function getEnaResult(): ENAAdjacencyResult | null {
  if (state.sessions.length === 0) {
    return null;
  }
  const key = String(state.dataVersion);
  if (cache.enaKey === key && cache.ena) {
    return cache.ena;
  }
  cache.ena = computeENAAdjacencyMatrix(state.sessions, {
    includeCategories: ['gameplay', 'scaffold'],
    windowSize: 4,
  });
  cache.enaKey = key;

  const availableArms = Object.keys(cache.ena.byArm).sort();
  if (availableArms.length > 0) {
    if (!availableArms.includes(state.enaSelectedArm)) {
      state.enaSelectedArm = availableArms.includes('llm_adaptive')
        ? 'llm_adaptive'
        : availableArms[0]!;
    }
    if (!availableArms.includes(state.enaContrastArmA)) {
      state.enaContrastArmA = availableArms.includes('llm_adaptive')
        ? 'llm_adaptive'
        : availableArms[0]!;
    }
    if (
      availableArms.length >= 2 &&
      (!availableArms.includes(state.enaContrastArmB) ||
        state.enaContrastArmB === state.enaContrastArmA)
    ) {
      state.enaContrastArmB =
        availableArms.find((a) => a === 'control' && a !== state.enaContrastArmA) ??
        availableArms.find((a) => a !== state.enaContrastArmA) ??
        availableArms[0]!;
    }
  }
  return cache.ena;
}

function getIntegrityReport(): DatasetIntegrityReport | null {
  if (state.sessions.length === 0) {
    return null;
  }
  const key = String(state.dataVersion);
  if (cache.integrityKey === key && cache.integrity) {
    return cache.integrity;
  }
  cache.integrity = auditDatasetIntegrity(state.sessions);
  cache.integrityKey = key;
  return cache.integrity;
}

function onSessionsUpdated(): void {
  state.dataVersion += 1;
  resetCaches();
  if (state.sessions.length === 0) {
    state.selectedSessionId = null;
    return;
  }
  const filtered = getFilteredSessions();
  if (!state.selectedSessionId || !filtered.some((r) => r.session.sessionId === state.selectedSessionId)) {
    state.selectedSessionId = filtered[0]?.session.sessionId ?? state.sessions[0]?.session.sessionId ?? null;
  }
}

function getFilteredSessions(): SessionRecord[] {
  if (state.armFilter === 'all') {
    return state.sessions;
  }
  return state.sessions.filter((r) => r.session.arm === state.armFilter);
}

async function loadFromIndexedDB(): Promise<void> {
  state.busy = true;
  render();
  try {
    state.sessions = await storage.listSessionRecords();
    onSessionsUpdated();
    state.statusMessage =
      state.sessions.length > 0
        ? `Loaded ${state.sessions.length} session(s) from local IndexedDB (opendgbl_kit_v1).`
        : 'Local IndexedDB is empty. Play examples/microgame-demo, batch-import JSON files, or generate 15 simulated classroom sessions.';
  } finally {
    state.busy = false;
    state.confirmClear = false;
    render();
  }
}

async function handleGenerateDemo(): Promise<void> {
  state.busy = true;
  render();
  try {
    const generated = await generateClassroomDemoSessions(storage, 15, {
      includeDelayedFollowUp: state.includeDelayedFollowUp,
    });
    state.sessions = await storage.listSessionRecords();
    onSessionsUpdated();
    state.statusMessage = state.includeDelayedFollowUp
      ? `Generated and persisted ${generated.length} longitudinal 2-wave sessions (15 learners × Day 1 + Day 14 Delayed Follow-up) in local IndexedDB.`
      : `Generated and persisted ${generated.length} simulated 3-arm classroom sessions in local IndexedDB.`;
  } finally {
    state.busy = false;
    state.confirmClear = false;
    render();
  }
}

async function handleImportFiles(files: FileList): Promise<void> {
  const fileList = Array.from(files);
  if (fileList.length === 0) {
    return;
  }
  state.busy = true;
  render();

  try {
    const incomingAll: SessionRecord[] = [];
    const failedFiles: string[] = [];

    for (const file of fileList) {
      try {
        const text = await file.text();
        const parsed = parseImportedSessionsJson(text);
        incomingAll.push(...parsed);
      } catch (err) {
        failedFiles.push(`${file.name} (${err instanceof Error ? err.message : String(err)})`);
      }
    }

    const existing = await storage.listSessionRecords();
    const mergeRes = mergeSessionRecords(existing, incomingAll);

    for (const rec of mergeRes.toPersist) {
      await storage.saveSession(rec.session);
      for (const ev of rec.events) {
        await storage.appendEvent(ev);
      }
    }

    state.sessions = await storage.listSessionRecords();
    onSessionsUpdated();

    const baseMsg = `Imported ${fileList.length} file(s): +${mergeRes.added} added, ${mergeRes.updated} updated, ${mergeRes.skipped} duplicate skipped.`;
    state.statusMessage =
      failedFiles.length > 0 ? `${baseMsg} Failed: ${failedFiles.join('; ')}` : baseMsg;
  } finally {
    state.busy = false;
    render();
  }
}

async function handleImportCodedCsv(file: File): Promise<void> {
  if (state.sessions.length === 0) {
    state.statusMessage = 'Load sessions first before importing an adjudicated coding worksheet CSV.';
    render();
    return;
  }
  state.busy = true;
  render();
  try {
    const csvText = await file.text();
    const prevCodesByEventId = new Map<string, string>();
    for (const rec of state.sessions) {
      for (const ev of rec.events) {
        prevCodesByEventId.set(ev.eventId, (ev.behaviorCodes ?? []).join('|'));
      }
    }

    const merged = mergeAdjudicatedCodes(state.sessions, csvText, { mode: 'merge' });
    if (merged.updatedEvents > 0) {
      for (const rec of merged.sessions) {
        let sessionModified = false;
        for (const ev of rec.events) {
          const nextKey = (ev.behaviorCodes ?? []).join('|');
          if (prevCodesByEventId.get(ev.eventId) !== nextKey) {
            sessionModified = true;
            await storage.appendEvent(ev);
          }
        }
        if (sessionModified) {
          await storage.saveSession(rec.session);
        }
      }
      state.sessions = merged.sessions;
      onSessionsUpdated();
    }
    state.statusMessage = `Imported coded ICR worksheet (${file.name}): ${merged.matchedEvents} matched, ${merged.updatedEvents} updated, ${merged.unmatchedRows} unmatched${merged.addedCodes.length > 0 ? ` (+${merged.addedCodes.length} code(s): ${merged.addedCodes.slice(0, 6).join(', ')})` : ''}.`;
  } catch (err) {
    state.statusMessage = `Failed to import coded CSV: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    state.busy = false;
    render();
  }
}

function handleDownloadRoster(): void {
  const roster = buildClassroomRoster({
    studyId: state.rosterStudyId,
    count: state.rosterCount,
    codePrefix: state.rosterPrefix,
  });
  const counts: Record<string, number> = {};
  for (const entry of roster.entries) {
    counts[entry.arm] = (counts[entry.arm] ?? 0) + 1;
  }
  const summary = Object.entries(counts)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
  const sample = roster.entries
    .slice(0, 6)
    .map((e) => `${e.code}:${e.arm}`)
    .join(' · ');

  state.rosterPreview = `Generated ${roster.entries.length} balanced entry codes (${summary}). Preview: ${sample}${roster.entries.length > 6 ? ' ...' : ''}`;
  triggerDownload(
    `opendgbl_roster_${roster.entries.length}.csv`,
    `${roster.toCSV()}\n`,
    'text/csv;charset=utf-8',
  );
  render();
}

async function handleClearDb(): Promise<void> {
  if (!state.confirmClear) {
    state.confirmClear = true;
    render();
    return;
  }
  await storage.clear();
  state.sessions = [];
  onSessionsUpdated();
  state.confirmClear = false;
  state.statusMessage = 'Cleared all sessions from local IndexedDB.';
  render();
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

type ExportFormat =
  | 'spss'
  | 'lsa_csv'
  | 'gseq'
  | 'ena'
  | 'ogd'
  | 'ogd_tsv'
  | 'xapi'
  | 'bundle'
  | 'coding_worksheet';

function handleExport(format: ExportFormat): void {
  if (state.sessions.length === 0) {
    return;
  }
  if (format === 'coding_worksheet') {
    const csv = exportCodingWorksheetCSV(state.sessions);
    triggerDownload('opendgbl_coding_worksheet.csv', `${csv}\n`, 'text/csv;charset=utf-8');
    return;
  }
  const bundle = getBundle();
  if (!bundle) {
    return;
  }
  switch (format) {
    case 'spss':
      triggerDownload(
        state.spssGranularity === 'subject'
          ? 'opendgbl_spss_subject_longitudinal.csv'
          : 'opendgbl_spss_wide.csv',
        bundle.exports.spssWideCsv,
        'text/csv;charset=utf-8',
      );
      break;
    case 'lsa_csv':
      triggerDownload('opendgbl_lsa_sequence.csv', bundle.exports.lsa.csv, 'text/csv;charset=utf-8');
      break;
    case 'gseq':
      triggerDownload('opendgbl_lsa_gseq.sds', bundle.exports.lsa.gseqSds, 'text/plain;charset=utf-8');
      break;
    case 'ena':
      triggerDownload('opendgbl_ena_stanza.csv', bundle.exports.enaStanzaCsv, 'text/csv;charset=utf-8');
      break;
    case 'ogd':
      triggerDownload(
        'opendgbl_opengamedata.jsonl',
        bundle.exports.openGameDataJsonl,
        'application/x-ndjson;charset=utf-8',
      );
      break;
    case 'ogd_tsv':
      triggerDownload(
        'opendgbl_opengamedata.tsv',
        bundle.exports.openGameDataTsv,
        'text/tab-separated-values;charset=utf-8',
      );
      break;
    case 'xapi':
      triggerDownload(
        'opendgbl_xapi_sg.json',
        JSON.stringify(bundle.exports.xapiSgStatements, null, 2),
        'application/json;charset=utf-8',
      );
      break;
    case 'bundle':
      triggerDownload(
        'opendgbl_anonymized_bundle.json',
        JSON.stringify(bundle, null, 2),
        'application/json;charset=utf-8',
      );
      break;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMs(ms: number): string {
  return `+${(ms / 1000).toFixed(1)}s`;
}

function collectPiiDiffPairs(
  rawSession: SessionRecord,
  cleanSession: SessionRecord,
): Array<{ location: string; rawText: string; scrubbedText: string }> {
  const pairs: Array<{ location: string; rawText: string; scrubbedText: string }> = [];

  if (rawSession.session.subjectId !== cleanSession.session.subjectId) {
    pairs.push({
      location: 'session.subjectId (release-time re-pseudonymization)',
      rawText: rawSession.session.subjectId,
      scrubbedText: cleanSession.session.subjectId,
    });
  }

  if (rawSession.session.metadata && cleanSession.session.metadata) {
    for (const [key, rawVal] of Object.entries(rawSession.session.metadata)) {
      const cleanVal = cleanSession.session.metadata[key];
      if (typeof rawVal === 'string' && typeof cleanVal === 'string' && rawVal !== cleanVal) {
        pairs.push({
          location: `session.metadata.${key}`,
          rawText: rawVal,
          scrubbedText: cleanVal,
        });
      }
    }
  }

  for (let i = 0; i < rawSession.events.length; i += 1) {
    const rawEv = rawSession.events[i]!;
    const cleanEv = cleanSession.events[i];
    if (!cleanEv) {
      continue;
    }

    for (const [k, rawVal] of Object.entries(rawEv.payload)) {
      const cleanVal = cleanEv.payload[k];
      if (typeof rawVal === 'string' && typeof cleanVal === 'string' && rawVal !== cleanVal) {
        pairs.push({
          location: `seq #${rawEv.seq} (${rawEv.eventType}) payload.${k}`,
          rawText: rawVal,
          scrubbedText: cleanVal,
        });
      }
    }

    if (rawEv.scaffoldAudit && cleanEv.scaffoldAudit) {
      if (
        rawEv.scaffoldAudit.learnerInput &&
        cleanEv.scaffoldAudit.learnerInput &&
        rawEv.scaffoldAudit.learnerInput !== cleanEv.scaffoldAudit.learnerInput
      ) {
        pairs.push({
          location: `seq #${rawEv.seq} scaffoldAudit.learnerInput`,
          rawText: rawEv.scaffoldAudit.learnerInput,
          scrubbedText: cleanEv.scaffoldAudit.learnerInput,
        });
      }
      if (
        rawEv.scaffoldAudit.rawResponse !== undefined &&
        cleanEv.scaffoldAudit.rawResponse === undefined
      ) {
        pairs.push({
          location: `seq #${rawEv.seq} scaffoldAudit.rawResponse`,
          rawText: rawEv.scaffoldAudit.rawResponse,
          scrubbedText: '[STRIPPED BY DEFAULT IN ANONYMIZED BUNDLE]',
        });
      }
    }
  }

  return pairs;
}

function renderRosterDrawer(): string {
  return `<details class="roster-drawer" data-testid="roster-drawer">
    <summary>Offline Classroom Balanced Roster Generator (Generate Entry Codes CSV)</summary>
    <div class="roster-grid">
      <label class="roster-field">
        Study ID
        <input id="input-roster-study" type="text" value="${escapeHtml(state.rosterStudyId)}" />
      </label>
      <label class="roster-field">
        Class Size (N)
        <input id="input-roster-count" type="number" min="3" max="5000" value="${state.rosterCount}" style="width: 96px;" />
      </label>
      <label class="roster-field">
        Code Prefix
        <input id="input-roster-prefix" type="text" value="${escapeHtml(state.rosterPrefix)}" style="width: 84px;" />
      </label>
      <button class="btn primary small" id="btn-dl-roster" type="button" data-testid="btn-dl-roster">
        Download Balanced Roster (.csv)
      </button>
    </div>
    ${
      state.rosterPreview
        ? `<div style="margin-top:8px;font-size:0.78rem;color:var(--muted);" class="mono">${escapeHtml(state.rosterPreview)}</div>`
        : ''
    }
  </details>`;
}

function renderKpiCards(): string {
  const totalEvents = state.sessions.reduce((acc, s) => acc + s.events.length, 0);
  const fidelity = getFidelitySummary();
  const armCounts: Record<string, number> = {};
  for (const s of state.sessions) {
    const key = String(s.session.arm);
    armCounts[key] = (armCounts[key] ?? 0) + 1;
  }
  const armSummary =
    Object.entries(armCounts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v}`)
      .join(' · ') || 'No sessions';

  const rawPiiCount = state.sessions.length > 0 ? getRawPiiReport().totalRedactions : 0;

  return `<section class="kpi-row" data-testid="fidelity-kpis">
    <div class="kpi-card">
      <div class="label">Sessions / Events</div>
      <div class="value" data-testid="kpi-sessions">${state.sessions.length} / ${totalEvents}</div>
      <div class="sub">${escapeHtml(armSummary)}</div>
    </div>
    <div class="kpi-card">
      <div class="label">Arm Adherence</div>
      <div class="value">${Math.round(fidelity.armAdherenceRate * 100)}%</div>
      <div class="sub">Deviations: ${fidelity.protocolDeviationCount} · Rate-limited: ${fidelity.rateLimitedCount}</div>
    </div>
    <div class="kpi-card">
      <div class="label">Spoiler Blocks</div>
      <div class="value" data-testid="kpi-spoiler-blocks">${fidelity.spoilerBlockCount}</div>
      <div class="sub">Guardrail trigger rate: ${Math.round(fidelity.guardrailTriggerRate * 100)}%</div>
    </div>
    <div class="kpi-card">
      <div class="label">Fallbacks / Latency</div>
      <div class="value">${fidelity.fallbackCount} / ${fidelity.meanLatencyMs}ms</div>
      <div class="sub">Fallback rate: ${Math.round(fidelity.fallbackRate * 100)}%</div>
    </div>
    <div class="kpi-card">
      <div class="label">PII Scrub Audit</div>
      <div class="value" data-testid="kpi-pii-redactions">${rawPiiCount} detected</div>
      <div class="sub">
        ${
          state.sessions.length > 0
            ? '<span class="pill ok" data-testid="pii-clean-badge">Auto-scrubbed on export</span>'
            : 'Load data to audit'
        }
      </div>
    </div>
    <div class="kpi-card">
      <div class="label">Reproducibility Drift</div>
      <div class="value">${fidelity.promptVersionDriftDetected || fidelity.modelVersionDriftDetected ? 'Drift' : 'Stable'}</div>
      <div class="sub">Models: ${fidelity.distinctModelIds.length} · Prompts: ${fidelity.distinctPromptTemplates.length}</div>
    </div>
  </section>`;
}

function renderExportBar(): string {
  const disabled = state.sessions.length === 0 ? 'disabled' : '';
  return `<section class="export-bar" data-testid="export-bar">
    <div class="export-controls">
      <div>
        <strong>1-Click Anonymized Research Exports &amp; ICR Qualitative Coding</strong>
        <div style="font-size: 0.76rem; color: var(--muted);">Derived exports compute lazily on demand; PII is scrubbed &amp; <code>rawResponse</code> stripped via <code>exportAnonymizedBundle()</code>.</div>
      </div>
      <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.78rem;font-weight:600;color:var(--muted);">
        SPSS Rows:
        <select id="select-spss-granularity" data-testid="select-spss-granularity">
          <option value="session" ${state.spssGranularity === 'session' ? 'selected' : ''}>Session-Level</option>
          <option value="subject" ${state.spssGranularity === 'subject' ? 'selected' : ''}>Subject-Level Longitudinal</option>
        </select>
      </label>
      <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.78rem;font-weight:600;color:var(--muted);">
        Release IDs:
        <select id="select-repseudonymize" data-testid="select-repseudonymize">
          <option value="none" ${state.rePseudonymizeMode === 'none' ? 'selected' : ''}>Keep Local (subj_...)</option>
          <option value="sequential" ${state.rePseudonymizeMode === 'sequential' ? 'selected' : ''}>Sequential Unlinkable (P001..P0N)</option>
          <option value="ephemeral_hash" ${state.rePseudonymizeMode === 'ephemeral_hash' ? 'selected' : ''}>Ephemeral Hash (One-Time Salt)</option>
        </select>
      </label>
    </div>
    <div class="export-buttons">
      <button class="btn small primary" data-export="spss" data-testid="btn-export-spss" ${disabled}>${state.spssGranularity === 'subject' ? 'SPSS Subject Longitudinal (.csv)' : 'SPSS Wide (.csv)'}</button>
      <button class="btn small" data-export="lsa_csv" ${disabled}>LSA Sequence (.csv)</button>
      <button class="btn small" data-export="gseq" ${disabled}>GSEQ (.sds)</button>
      <button class="btn small" data-export="ena" ${disabled}>ENA Stanza (.csv)</button>
      <button class="btn small" data-export="ogd" ${disabled}>OpenGameData (.jsonl)</button>
      <button class="btn small" data-export="ogd_tsv" ${disabled}>OpenGameData (.tsv)</button>
      <button class="btn small" data-export="xapi" ${disabled}>xAPI-SG (.json)</button>
      <button class="btn small" data-export="bundle" ${disabled}>Full Bundle (.json)</button>
      <button class="btn small" data-export="coding_worksheet" data-testid="btn-export-coding-worksheet" ${disabled}>Coding Worksheet (.csv)</button>
      <label class="btn small file-label ${state.sessions.length === 0 ? 'disabled' : ''}" data-testid="label-import-coded-csv">
        Import Coded CSV
        <input id="input-import-coded-csv" data-testid="input-import-coded-csv" type="file" accept=".csv,text/csv" ${disabled} />
      </label>
    </div>
  </section>`;
}

function renderEventCard(ev: TimelineEvent): string {
  const audit = ev.scaffoldAudit;
  const payloadSummary = Object.entries(ev.payload)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(' · ');

  return `<article class="event-card ${ev.category === 'fidelity' ? 'is-fidelity' : ''}">
    <div class="event-head">
      <span class="mono" style="font-weight:700;">#${ev.seq}</span>
      <span class="mono" style="color:var(--muted);">${formatMs(ev.elapsedMs)}</span>
      <span class="pill cat-${ev.category}">${escapeHtml(ev.category)}</span>
      <strong>${escapeHtml(ev.eventType)}</strong>
      ${ev.levelId ? `<span class="pill">${escapeHtml(ev.levelId)}</span>` : ''}
      ${
        ev.behaviorCodes && ev.behaviorCodes.length > 0
          ? ev.behaviorCodes.map((c) => `<span class="pill mono">${escapeHtml(c)}</span>`).join('')
          : ''
      }
    </div>
    ${payloadSummary ? `<div class="event-payload">${escapeHtml(payloadSummary)}</div>` : ''}
    ${
      audit
        ? `<div class="audit-box ${audit.fallbackUsed ? 'blocked' : ''}">
            <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:4px;">
              <strong>Scaffold Audit</strong>
              <span class="pill ${audit.guardrailAction === 'block_fallback' ? 'danger' : 'ok'}">${escapeHtml(audit.guardrailAction)}</span>
              ${audit.fallbackUsed ? '<span class="pill warn">fallbackUsed=true</span>' : ''}
              ${audit.guardrailFindings.map((f) => `<span class="pill warn">${escapeHtml(f.ruleId)}</span>`).join('')}
            </div>
            ${audit.learnerInput ? `<div><strong>Learner:</strong> ${escapeHtml(audit.learnerInput)}</div>` : ''}
            <div><strong>Delivered:</strong> ${audit.deliveredResponse ? escapeHtml(audit.deliveredResponse) : '<em>(suppressed on control arm)</em>'}</div>
            <div class="audit-grid">
              <span>model=${escapeHtml(audit.modelId)}</span>
              <span>template=${escapeHtml(audit.promptTemplateId)}</span>
              <span>hash=${escapeHtml(audit.promptHash.slice(0, 12))}</span>
              <span>latency=${audit.latencyMs}ms</span>
            </div>
          </div>`
        : ''
    }
  </article>`;
}

function renderENATab(ena: ENAAdjacencyResult): string {
  const arms = Object.keys(ena.byArm).sort();
  const singleNet = ena.byArm[state.enaSelectedArm] ?? ena.byArm[arms[0] ?? ''];
  const contrast = resolveENAArmContrast(ena, state.enaContrastArmA, state.enaContrastArmB);
  const topDiffs = contrast?.topDifferences.slice(0, 10) ?? [];

  return `<div data-testid="ena-panel">
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
      <span class="pill mono">Window: W=${ena.windowSize} (Shaffer-Ruis)</span>
      <span class="pill">Sphere Norm: L2 Unit</span>
      <span class="pill mono">Units: ${ena.totalUnits}</span>
      <span class="pill mono">Codes: ${ena.codes.length}</span>
    </div>

    <div class="ena-grid">
      <div class="ena-card">
        <div class="ena-card-head">
          <h3>Single-Arm Epistemic Network</h3>
          <select id="select-ena-single-arm" data-testid="select-ena-single-arm">
            ${arms
              .map(
                (arm) => `<option value="${escapeHtml(arm)}" ${state.enaSelectedArm === arm ? 'selected' : ''}>${escapeHtml(arm)} (n=${ena.byArm[arm]!.unitCount})</option>`,
              )
              .join('')}
          </select>
        </div>
        ${singleNet ? renderENANetworkSvg(singleNet, ena.codes) : '<div class="empty-state">No arm data.</div>'}
        <div class="ena-legend">
          <span><span class="legend-dot" style="background:#0f766e;"></span>Edge thickness &amp; opacity = mean normalized co-occurrence</span>
          <span><span class="legend-dot" style="background:#0f172a;"></span>Node radius = node strength</span>
        </div>
      </div>

      <div class="ena-card">
        <div class="ena-card-head">
          <h3>Pairwise Arm Contrast</h3>
          <div style="display:flex;align-items:center;gap:6px;">
            <select id="select-ena-arm-a" data-testid="select-ena-arm-a" ${arms.length < 2 ? 'disabled' : ''}>
              ${arms
                .map(
                  (arm) => `<option value="${escapeHtml(arm)}" ${state.enaContrastArmA === arm ? 'selected' : ''}>${escapeHtml(arm)}</option>`,
                )
                .join('')}
            </select>
            <span style="font-size:0.78rem;color:var(--muted);">vs</span>
            <select id="select-ena-arm-b" data-testid="select-ena-arm-b" ${arms.length < 2 ? 'disabled' : ''}>
              ${arms
                .map(
                  (arm) => `<option value="${escapeHtml(arm)}" ${state.enaContrastArmB === arm ? 'selected' : ''}>${escapeHtml(arm)}</option>`,
                )
                .join('')}
            </select>
          </div>
        </div>
        ${
          contrast
            ? `${renderENAContrastSvg(contrast, ena.codes, ena.byArm)}
               <div class="ena-legend">
                 <span><span class="legend-dot" style="background:#0f766e;"></span>${escapeHtml(contrast.armA)} &gt; ${escapeHtml(contrast.armB)} (+)</span>
                 <span><span class="legend-dot" style="background:#ea580c;"></span>${escapeHtml(contrast.armB)} &gt; ${escapeHtml(contrast.armA)} (-)</span>
               </div>`
            : '<div class="empty-state">Load at least two distinct experimental arms to compare ENA contrast networks.</div>'
        }
      </div>
    </div>

    ${
      contrast
        ? `<h3 class="section-subhead">Top Pairwise Co-Occurrence Differences (${escapeHtml(contrast.armA)} − ${escapeHtml(contrast.armB)})</h3>
           <table>
             <thead>
               <tr>
                 <th>Edge Pair</th>
                 <th>${escapeHtml(contrast.armA)}</th>
                 <th>${escapeHtml(contrast.armB)}</th>
                 <th>Difference (Δ)</th>
               </tr>
             </thead>
             <tbody>
               ${
                 topDiffs.length > 0
                   ? topDiffs
                       .map(
                         (e) => `<tr>
                           <td class="mono">${escapeHtml(e.source)} ↔ ${escapeHtml(e.target)}</td>
                           <td class="mono">${e.weightA.toFixed(4)}</td>
                           <td class="mono">${e.weightB.toFixed(4)}</td>
                           <td class="mono" style="color:${e.diff >= 0 ? '#0f766e' : '#ea580c'};font-weight:700;">
                             ${e.diff >= 0 ? '+' : ''}${e.diff.toFixed(4)}
                           </td>
                         </tr>`,
                       )
                       .join('')
                   : '<tr><td colspan="4" style="color:var(--muted);">No co-occurrence edges recorded.</td></tr>'
               }
             </tbody>
           </table>`
        : ''
    }
  </div>`;
}

function renderDetailPane(): string {
  const selectedRaw = state.sessions.find((s) => s.session.sessionId === state.selectedSessionId) ?? null;

  if (!selectedRaw) {
    return `<div class="panel">
      <div class="empty-state">
        <h3>No Sessions Loaded</h3>
        <p>Click <strong>Generate 15-Student Classroom Demo</strong> above, batch-import multiple classroom JSON files, or play <code>examples/microgame-demo</code> on the same origin.</p>
      </div>
    </div>`;
  }

  let tabContent = '';
  let exportSubjectIdNote = '';

  if (state.activeTab === 'timeline') {
    const sortedEvents = [...selectedRaw.events].sort((a, b) => a.seq - b.seq);
    tabContent = `<div class="timeline" data-testid="timeline-list">
      ${sortedEvents.map(renderEventCard).join('')}
    </div>`;
  } else if (state.activeTab === 'pii') {
    const bundle = getBundle();
    const selectedClean =
      bundle?.sessions.find((s) => s.session.sessionId === state.selectedSessionId) ?? null;
    if (selectedClean && selectedClean.session.subjectId !== selectedRaw.session.subjectId) {
      exportSubjectIdNote = ` · Export ID: <code>${escapeHtml(selectedClean.session.subjectId)}</code>`;
    }
    const manifest = bundle!.manifest;
    const diffs = selectedClean ? collectPiiDiffPairs(selectedRaw, selectedClean) : [];
    const ruleRows = Object.entries(manifest.piiRedactionsByRule);
    const remaining = detectPII(bundle!.sessions).totalRedactions;

    tabContent = `<div data-testid="pii-audit-panel">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;">
        <span class="pill ${remaining === 0 ? 'ok' : 'danger'}">Anonymized Export Scan: ${remaining} PII remaining</span>
        <span class="pill">Release IDs: ${escapeHtml(manifest.rePseudonymizeMode)}</span>
        <span class="pill">Total Redactions: ${manifest.piiRedactionCount}</span>
        <span class="pill">rawResponses Stripped: ${manifest.rawResponsesStripped}</span>
      </div>
      ${
        ruleRows.length > 0
          ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
              ${ruleRows.map(([r, c]) => `<span class="pill mono">${escapeHtml(r)}: ${c}</span>`).join('')}
            </div>`
          : ''
      }
      <div class="diff-grid">
        <div class="diff-col">
          <h3>Raw Local Record (${escapeHtml(selectedRaw.session.subjectId)})</h3>
          <div class="diff-list">
            ${
              diffs.length > 0
                ? diffs
                    .map(
                      (d) => `<div class="diff-item">
                        <div style="color:var(--muted);margin-bottom:3px;">${escapeHtml(d.location)}</div>
                        <div style="color:var(--red);">${escapeHtml(d.rawText)}</div>
                      </div>`,
                    )
                    .join('')
                : '<div class="diff-item">No raw PII detected in this session.</div>'
            }
          </div>
        </div>
        <div class="diff-col">
          <h3>Anonymized Export Preview (${escapeHtml(selectedClean?.session.subjectId ?? '')})</h3>
          <div class="diff-list">
            ${
              diffs.length > 0
                ? diffs
                    .map(
                      (d) => `<div class="diff-item">
                        <div style="color:var(--muted);margin-bottom:3px;">${escapeHtml(d.location)}</div>
                        <div style="color:var(--green);">${escapeHtml(d.scrubbedText)}</div>
                      </div>`,
                    )
                    .join('')
                : '<div class="diff-item">Session is already clean.</div>'
            }
          </div>
        </div>
      </div>
    </div>`;
  } else if (state.activeTab === 'lsa') {
    const lsa = getLsaResult()!;
    const sig = lsa.transitionMatrix.significantTransitions.slice(0, 12);
    tabContent = `<div data-testid="lsa-panel">
      <div class="lsa-controls">
        <div class="lag-group" role="group" aria-label="LSA Lag Order">
          <span style="font-weight:600;color:var(--muted);margin-right:4px;">Lag Order:</span>
          ${([1, 2, 3] as const)
            .map(
              (lagVal) => `<button type="button" class="chip ${state.lsaLag === lagVal ? 'active' : ''}" data-lsa-lag="${lagVal}" data-testid="btn-lsa-lag-${lagVal}">Lag ${lagVal}</button>`,
            )
            .join('')}
        </div>
        <label class="check-label">
          <input id="chk-lsa-collapse" data-testid="chk-lsa-collapse" type="checkbox" ${state.lsaCollapseDuplicates ? 'checked' : ''} />
          Collapse consecutive duplicates (<code>A, A → A</code>)
        </label>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
        <span class="pill" data-testid="lsa-total-transitions">Total Lag-${lsa.transitionMatrix.lag} Transitions: ${lsa.transitionMatrix.totalTransitions}</span>
        <span class="pill">Distinct Codes: ${lsa.transitionMatrix.codes.length}</span>
        <span class="pill">Significant (|z| >= 1.96): ${lsa.transitionMatrix.significantTransitions.length}</span>
        <span class="pill ok" data-testid="lsa-fdr-count">FDR ≤ ${lsa.transitionMatrix.fdrAlpha}: ${lsa.transitionMatrix.fdrSignificantTransitions.length}</span>
        ${state.lsaCollapseDuplicates ? '<span class="pill ok">Consecutive Duplicates Collapsed</span>' : ''}
      </div>
      <table>
        <thead>
          <tr><th>Given → Target (Lag ${lsa.transitionMatrix.lag})</th><th>Observed</th><th>Expected</th><th>Bakeman-Quera z</th><th>p</th><th>BH-FDR q</th></tr>
        </thead>
        <tbody>
          ${
            sig.length > 0
              ? sig
                  .map(
                    (cell) => `<tr>
                      <td class="mono">${escapeHtml(cell.given)} → ${escapeHtml(cell.target)}</td>
                      <td class="mono">${cell.observed}</td>
                      <td class="mono">${cell.expected.toFixed(2)}</td>
                      <td class="mono" style="color:${cell.zScore >= 1.96 ? 'var(--green)' : 'var(--red)'};font-weight:700;">
                        ${cell.zScore >= 0 ? '+' : ''}${cell.zScore.toFixed(2)}
                      </td>
                      <td class="mono">${cell.pValue < 0.0001 ? '<0.0001' : cell.pValue.toFixed(4)}</td>
                      <td class="mono" style="font-weight:${cell.significantFdr ? '700' : '400'};color:${cell.significantFdr ? 'var(--green)' : 'var(--muted)'};">
                        ${cell.qValueFdr < 0.0001 ? '<0.0001' : cell.qValueFdr.toFixed(4)}${cell.significantFdr ? ' *' : ''}
                      </td>
                    </tr>`,
                  )
                  .join('')
              : '<tr><td colspan="6" style="color:var(--muted);">No transitions reached |z| >= 1.96 under current lag/collapse settings.</td></tr>'
          }
        </tbody>
      </table>
      <pre class="code-preview" data-testid="gseq-preview">${escapeHtml(lsa.gseqSds.split('\n').slice(0, 18).join('\n'))}</pre>
    </div>`;
  } else if (state.activeTab === 'ena') {
    const ena = getEnaResult();
    tabContent = ena
      ? renderENATab(ena)
      : '<div class="empty-state">No ENA data available.</div>';
  } else {
    const integrity = getIntegrityReport();
    tabContent = integrity
      ? renderIntegrityAuditView(integrity)
      : '<div class="empty-state">No integrity audit available.</div>';
  }

  return `<section class="panel">
    <div class="panel-head">
      <div>
        <h2 class="mono">${escapeHtml(selectedRaw.session.subjectId)} · ${escapeHtml(selectedRaw.session.sessionId)}</h2>
        <div style="font-size:0.76rem;color:var(--muted);">
          Arm: <strong>${escapeHtml(selectedRaw.session.arm)}</strong> · Study: <code>${escapeHtml(selectedRaw.session.studyId)}</code> · ${selectedRaw.events.length} events${exportSubjectIdNote}
        </div>
      </div>
      <div class="tabs">
        <button class="tab-btn ${state.activeTab === 'timeline' ? 'active' : ''}" data-tab="timeline" data-testid="tab-timeline" type="button">Unified Timeline</button>
        <button class="tab-btn ${state.activeTab === 'pii' ? 'active' : ''}" data-tab="pii" data-testid="tab-pii" type="button">PII Scrub</button>
        <button class="tab-btn ${state.activeTab === 'lsa' ? 'active' : ''}" data-tab="lsa" data-testid="tab-lsa" type="button">LSA &amp; GSEQ</button>
        <button class="tab-btn ${state.activeTab === 'ena' ? 'active' : ''}" data-tab="ena" data-testid="tab-ena" type="button">ENA Network Contrast</button>
        <button class="tab-btn ${state.activeTab === 'integrity' ? 'active' : ''}" data-tab="integrity" data-testid="tab-integrity" type="button">RCT Integrity &amp; Attrition</button>
      </div>
    </div>
    <div class="panel-body">${tabContent}</div>
  </section>`;
}

function renderSessionList(): string {
  const filtered = getFilteredSessions();
  const arms = ['all', 'control', 'static_hint', 'llm_adaptive'];

  return `<aside class="panel">
    <div class="panel-head">
      <h2>Local Sessions (${filtered.length})</h2>
    </div>
    <div class="filter-row">
      ${arms
        .map(
          (arm) => `<button type="button" class="chip ${state.armFilter === arm ? 'active' : ''}" data-arm-filter="${arm}">
            ${arm}
          </button>`,
        )
        .join('')}
    </div>
    <div class="session-list" data-testid="session-list">
      ${
        filtered.length === 0
          ? '<div class="empty-state">No matching sessions.</div>'
          : filtered
              .map((rec) => {
                const fid = computeFidelitySummary(rec.events);
                const selected = rec.session.sessionId === state.selectedSessionId;
                return `<button type="button" class="session-item ${selected ? 'selected' : ''}" data-session-id="${escapeHtml(rec.session.sessionId)}">
                  <div class="session-top">
                    <span class="mono" style="font-size:0.8rem;font-weight:700;">${escapeHtml(rec.session.subjectId)}</span>
                    <span class="pill arm-${escapeHtml(rec.session.arm)}">${escapeHtml(rec.session.arm)}</span>
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:6px;font-size:0.74rem;color:var(--muted);">
                    <span>${rec.events.length} events</span>
                    ${fid.spoilerBlockCount > 0 ? `<span class="pill warn">${fid.spoilerBlockCount} spoiler block</span>` : ''}
                    ${!rec.session.endedAtIso ? '<span class="pill">in progress</span>' : ''}
                  </div>
                </button>`;
              })
              .join('')
      }
    </div>
  </aside>`;
}

function render(): void {
  const root = document.getElementById('app');
  if (!root) {
    return;
  }

  root.innerHTML = `<main class="shell">
    <header class="header">
      <div>
        <h1>OpenDGBL-Kit · Local Browser Inspector &amp; Research Exporter (v0.5.0)</h1>
        <p>Zero-backend workbench reading browser IndexedDB (<code>opendgbl_kit_v1</code>) or batch-imported classroom JSON files.</p>
      </div>
      <div class="toolbar">
        <a class="btn" href="../demo/" data-testid="link-demo">← Photon Lab Demo</a>
        <label class="check-pill">
          <input id="chk-delayed-followup" data-testid="chk-delayed-followup" type="checkbox" ${state.includeDelayedFollowUp ? 'checked' : ''} />
          Include Day-14 Delayed Follow-up
        </label>
        <button class="btn primary" id="btn-gen-demo" type="button" data-testid="btn-gen-demo" ${state.busy ? 'disabled' : ''}>
          Generate 15-Student Classroom Demo
        </button>
        <button class="btn" id="btn-refresh" type="button" ${state.busy ? 'disabled' : ''}>Refresh IndexedDB</button>
        <label class="btn file-label">
          Batch Import JSON(s)
          <input id="input-import-file" type="file" accept=".json,application/json" multiple />
        </label>
        <button class="btn ${state.confirmClear ? 'danger' : ''}" id="btn-clear-db" type="button" data-testid="btn-clear-db" ${state.sessions.length === 0 ? 'disabled' : ''}>
          ${state.confirmClear ? 'Click Again to Confirm Clear' : 'Clear Local DB'}
        </button>
      </div>
    </header>

    ${state.statusMessage ? `<div class="status-note" data-testid="status-note">${escapeHtml(state.statusMessage)}</div>` : ''}

    ${renderRosterDrawer()}
    ${renderKpiCards()}
    ${renderExportBar()}

    <section class="workbench">
      ${renderSessionList()}
      ${renderDetailPane()}
    </section>
  </main>`;

  bindEvents();
}

function bindEvents(): void {
  document.getElementById('btn-refresh')?.addEventListener('click', () => {
    void loadFromIndexedDB();
  });

  document.getElementById('btn-gen-demo')?.addEventListener('click', () => {
    void handleGenerateDemo();
  });

  document.getElementById('btn-clear-db')?.addEventListener('click', () => {
    void handleClearDb();
  });

  const fileInput = document.getElementById('input-import-file') as HTMLInputElement | null;
  fileInput?.addEventListener('change', () => {
    if (fileInput.files && fileInput.files.length > 0) {
      void handleImportFiles(fileInput.files);
    }
  });

  const codedCsvInput = document.getElementById('input-import-coded-csv') as HTMLInputElement | null;
  codedCsvInput?.addEventListener('change', () => {
    const file = codedCsvInput.files?.[0];
    if (file) {
      void handleImportCodedCsv(file);
    }
  });

  const rosterStudy = document.getElementById('input-roster-study') as HTMLInputElement | null;
  rosterStudy?.addEventListener('input', () => {
    state.rosterStudyId = rosterStudy.value;
  });
  const rosterCount = document.getElementById('input-roster-count') as HTMLInputElement | null;
  rosterCount?.addEventListener('input', () => {
    state.rosterCount = Math.max(1, Number(rosterCount.value) || 30);
  });
  const rosterPrefix = document.getElementById('input-roster-prefix') as HTMLInputElement | null;
  rosterPrefix?.addEventListener('input', () => {
    state.rosterPrefix = rosterPrefix.value;
  });
  document.getElementById('btn-dl-roster')?.addEventListener('click', () => {
    handleDownloadRoster();
  });

  const delayedCheck = document.getElementById('chk-delayed-followup') as HTMLInputElement | null;
  delayedCheck?.addEventListener('change', () => {
    state.includeDelayedFollowUp = delayedCheck.checked;
  });

  const spssGranularitySelect = document.getElementById(
    'select-spss-granularity',
  ) as HTMLSelectElement | null;
  spssGranularitySelect?.addEventListener('change', () => {
    state.spssGranularity = spssGranularitySelect.value === 'subject' ? 'subject' : 'session';
    render();
  });

  const repseudoSelect = document.getElementById('select-repseudonymize') as HTMLSelectElement | null;
  repseudoSelect?.addEventListener('change', () => {
    const val = repseudoSelect.value;
    state.rePseudonymizeMode =
      val === 'sequential' || val === 'ephemeral_hash' ? val : 'none';
    render();
  });

  document.getElementById('btn-dl-integrity-md')?.addEventListener('click', () => {
    const integrity = getIntegrityReport();
    if (integrity) {
      triggerDownload(
        'opendgbl_rct_integrity_report.md',
        renderIntegrityAuditMarkdown(integrity),
        'text/markdown;charset=utf-8',
      );
    }
  });

  document.getElementById('btn-dl-integrity-json')?.addEventListener('click', () => {
    const integrity = getIntegrityReport();
    if (integrity) {
      triggerDownload(
        'opendgbl_rct_integrity_report.json',
        `${JSON.stringify(integrity, null, 2)}\n`,
        'application/json;charset=utf-8',
      );
    }
  });

  document.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fmt = btn.dataset.export as ExportFormat | undefined;
      if (fmt) {
        handleExport(fmt);
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-arm-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const arm = btn.dataset.armFilter;
      if (arm) {
        state.armFilter = arm;
        const filtered = getFilteredSessions();
        if (!filtered.some((s) => s.session.sessionId === state.selectedSessionId)) {
          state.selectedSessionId = filtered[0]?.session.sessionId ?? null;
        }
        render();
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-session-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sid = btn.dataset.sessionId;
      if (sid) {
        state.selectedSessionId = sid;
        render();
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab as DetailTab | undefined;
      if (tab) {
        state.activeTab = tab;
        render();
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-lsa-lag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextLag = normalizeLSALag(Number(btn.dataset.lsaLag));
      if (nextLag !== state.lsaLag) {
        state.lsaLag = nextLag;
        render();
      }
    });
  });

  const lsaCollapse = document.getElementById('chk-lsa-collapse') as HTMLInputElement | null;
  lsaCollapse?.addEventListener('change', () => {
    state.lsaCollapseDuplicates = lsaCollapse.checked;
    render();
  });

  const singleArmSelect = document.getElementById('select-ena-single-arm') as HTMLSelectElement | null;
  singleArmSelect?.addEventListener('change', () => {
    state.enaSelectedArm = singleArmSelect.value;
    render();
  });

  const contrastArmA = document.getElementById('select-ena-arm-a') as HTMLSelectElement | null;
  contrastArmA?.addEventListener('change', () => {
    state.enaContrastArmA = contrastArmA.value;
    render();
  });

  const contrastArmB = document.getElementById('select-ena-arm-b') as HTMLSelectElement | null;
  contrastArmB?.addEventListener('change', () => {
    state.enaContrastArmB = contrastArmB.value;
    render();
  });
}

void loadFromIndexedDB();
