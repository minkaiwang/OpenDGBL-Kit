import {
  detectPII,
  IndexedDBStorageAdapter,
  type SessionRecord,
  type TimelineEvent,
} from '@opendgbl/core';
import { computeFidelitySummary } from '@opendgbl/scaffold';
import {
  exportAnonymizedBundle,
  type AnonymizedBundle,
} from '@opendgbl/exporters';
import {
  generateClassroomDemoSessions,
  parseImportedSessionsJson,
} from './demo-data.js';

type DetailTab = 'timeline' | 'pii' | 'lsa';

interface InspectorState {
  sessions: SessionRecord[];
  bundle: AnonymizedBundle | null;
  selectedSessionId: string | null;
  armFilter: string;
  activeTab: DetailTab;
  statusMessage: string;
  confirmClear: boolean;
  busy: boolean;
}

const storage = new IndexedDBStorageAdapter();

const state: InspectorState = {
  sessions: [],
  bundle: null,
  selectedSessionId: null,
  armFilter: 'all',
  activeTab: 'timeline',
  statusMessage: '',
  confirmClear: false,
  busy: false,
};

function recomputeDerived(): void {
  if (state.sessions.length === 0) {
    state.bundle = null;
    state.selectedSessionId = null;
    return;
  }

  state.bundle = exportAnonymizedBundle(state.sessions, {
    lsaOptions: { includeCategories: ['gameplay', 'scaffold'] },
    enaOptions: { includeCategories: ['gameplay', 'scaffold'] },
  });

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
    recomputeDerived();
    state.statusMessage =
      state.sessions.length > 0
        ? `Loaded ${state.sessions.length} session(s) from local IndexedDB (opendgbl_kit_v1).`
        : 'Local IndexedDB is empty. Play examples/microgame-demo, import JSON, or generate 15 simulated classroom sessions.';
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
    const generated = await generateClassroomDemoSessions(storage, 15);
    state.sessions = await storage.listSessionRecords();
    recomputeDerived();
    state.statusMessage = `Generated and persisted ${generated.length} simulated 3-arm classroom sessions in local IndexedDB.`;
  } finally {
    state.busy = false;
    state.confirmClear = false;
    render();
  }
}

async function handleImportFile(file: File): Promise<void> {
  try {
    const text = await file.text();
    const imported = parseImportedSessionsJson(text);
    for (const rec of imported) {
      await storage.saveSession(rec.session);
      for (const ev of rec.events) {
        await storage.appendEvent(ev);
      }
    }
    state.sessions = await storage.listSessionRecords();
    recomputeDerived();
    state.statusMessage = `Imported ${imported.length} session(s) from "${file.name}" into local IndexedDB.`;
  } catch (err) {
    state.statusMessage = `Import failed: ${err instanceof Error ? err.message : String(err)}`;
  }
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
  state.bundle = null;
  state.selectedSessionId = null;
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

function handleExport(format: 'spss' | 'lsa_csv' | 'gseq' | 'ena' | 'ogd' | 'xapi' | 'bundle'): void {
  if (!state.bundle) {
    return;
  }
  switch (format) {
    case 'spss':
      triggerDownload('opendgbl_spss_wide.csv', state.bundle.exports.spssWideCsv, 'text/csv;charset=utf-8');
      break;
    case 'lsa_csv':
      triggerDownload('opendgbl_lsa_sequence.csv', state.bundle.exports.lsa.csv, 'text/csv;charset=utf-8');
      break;
    case 'gseq':
      triggerDownload('opendgbl_lsa_gseq.sds', state.bundle.exports.lsa.gseqSds, 'text/plain;charset=utf-8');
      break;
    case 'ena':
      triggerDownload('opendgbl_ena_stanza.csv', state.bundle.exports.enaStanzaCsv, 'text/csv;charset=utf-8');
      break;
    case 'ogd':
      triggerDownload(
        'opendgbl_opengamedata.jsonl',
        state.bundle.exports.openGameDataJsonl,
        'application/x-ndjson;charset=utf-8',
      );
      break;
    case 'xapi':
      triggerDownload(
        'opendgbl_xapi_sg.json',
        JSON.stringify(state.bundle.exports.xapiSgStatements, null, 2),
        'application/json;charset=utf-8',
      );
      break;
    case 'bundle':
      triggerDownload(
        'opendgbl_anonymized_bundle.json',
        JSON.stringify(state.bundle, null, 2),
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

function renderKpiCards(): string {
  const allEvents = state.sessions.flatMap((s) => s.events);
  const fidelity = computeFidelitySummary(allEvents);
  const manifest = state.bundle?.manifest;
  const armCounts = manifest?.armCounts ?? {};
  const armSummary = Object.entries(armCounts)
    .map(([k, v]) => `${k}:${v}`)
    .join(' · ') || 'No sessions';

  const remainingPii = state.bundle ? detectPII(state.bundle.sessions).totalRedactions : 0;

  return `<section class="kpi-row" data-testid="fidelity-kpis">
    <div class="kpi-card">
      <div class="label">Sessions / Events</div>
      <div class="value" data-testid="kpi-sessions">${state.sessions.length} / ${allEvents.length}</div>
      <div class="sub">${escapeHtml(armSummary)}</div>
    </div>
    <div class="kpi-card">
      <div class="label">Arm Adherence</div>
      <div class="value">${Math.round(fidelity.armAdherenceRate * 100)}%</div>
      <div class="sub">Protocol deviations: ${fidelity.protocolDeviationCount}</div>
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
      <div class="value" data-testid="kpi-pii-redactions">${manifest?.piiRedactionCount ?? 0} scrubbed</div>
      <div class="sub">
        ${
          state.bundle
            ? remainingPii === 0
              ? '<span class="pill ok" data-testid="pii-clean-badge">0 PII remaining</span>'
              : `<span class="pill danger">${remainingPii} remaining</span>`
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
  const disabled = !state.bundle ? 'disabled' : '';
  return `<section class="export-bar" data-testid="export-bar">
    <div>
      <strong>1-Click Anonymized Research Exports</strong>
      <div style="font-size: 0.76rem; color: var(--muted);">All downloads run through <code>exportAnonymizedBundle()</code> (PII-scrubbed &amp; rawResponse stripped).</div>
    </div>
    <div class="export-buttons">
      <button class="btn small primary" data-export="spss" ${disabled}>SPSS Wide (.csv)</button>
      <button class="btn small" data-export="lsa_csv" ${disabled}>LSA Sequence (.csv)</button>
      <button class="btn small" data-export="gseq" ${disabled}>GSEQ (.sds)</button>
      <button class="btn small" data-export="ena" ${disabled}>ENA Stanza (.csv)</button>
      <button class="btn small" data-export="ogd" ${disabled}>OpenGameData (.jsonl)</button>
      <button class="btn small" data-export="xapi" ${disabled}>xAPI-SG (.json)</button>
      <button class="btn small" data-export="bundle" ${disabled}>Full Bundle (.json)</button>
    </div>
  </section>`;
}

function renderEventCard(ev: TimelineEvent): string {
  const audit = ev.scaffoldAudit;
  const payloadSummary = Object.entries(ev.payload)
    .map(([k, v]) => `${k}=${typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v)}`)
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

function renderDetailPane(): string {
  const selectedRaw = state.sessions.find((s) => s.session.sessionId === state.selectedSessionId) ?? null;
  const selectedClean =
    state.bundle?.sessions.find((s) => s.session.sessionId === state.selectedSessionId) ?? null;

  if (!selectedRaw || !state.bundle) {
    return `<div class="panel">
      <div class="empty-state">
        <h3>No Sessions Loaded</h3>
        <p>Click <strong>Generate 15-Student Classroom Demo</strong> above, import a JSON bundle, or play <code>examples/microgame-demo</code> on the same origin.</p>
      </div>
    </div>`;
  }

  let tabContent = '';

  if (state.activeTab === 'timeline') {
    const sortedEvents = [...selectedRaw.events].sort((a, b) => a.seq - b.seq);
    tabContent = `<div class="timeline" data-testid="timeline-list">
      ${sortedEvents.map(renderEventCard).join('')}
    </div>`;
  } else if (state.activeTab === 'pii') {
    const manifest = state.bundle.manifest;
    const diffs = selectedClean ? collectPiiDiffPairs(selectedRaw, selectedClean) : [];
    const ruleRows = Object.entries(manifest.piiRedactionsByRule);
    const remaining = detectPII(state.bundle.sessions).totalRedactions;

    tabContent = `<div data-testid="pii-audit-panel">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;">
        <span class="pill ${remaining === 0 ? 'ok' : 'danger'}">Anonymized Export Scan: ${remaining} PII remaining</span>
        <span class="pill">Total Redactions (All Sessions): ${manifest.piiRedactionCount}</span>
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
          <h3>Anonymized Export Preview</h3>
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
  } else {
    const lsa = state.bundle.exports.lsa;
    const sig = lsa.transitionMatrix.significantTransitions.slice(0, 12);
    tabContent = `<div data-testid="lsa-panel">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
        <span class="pill">Total Lag-1 Transitions: ${lsa.transitionMatrix.totalTransitions}</span>
        <span class="pill">Distinct Codes: ${lsa.transitionMatrix.codes.length}</span>
        <span class="pill">Significant (|z| >= 1.96): ${lsa.transitionMatrix.significantTransitions.length}</span>
      </div>
      <table>
        <thead>
          <tr><th>Given → Target</th><th>Observed</th><th>Expected</th><th>Bakeman-Quera z</th></tr>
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
                    </tr>`,
                  )
                  .join('')
              : '<tr><td colspan="4" style="color:var(--muted);">No transitions reached |z| >= 1.96 yet.</td></tr>'
          }
        </tbody>
      </table>
      <pre class="code-preview">${escapeHtml(lsa.gseqSds.split('\n').slice(0, 18).join('\n'))}</pre>
    </div>`;
  }

  return `<section class="panel">
    <div class="panel-head">
      <div>
        <h2 class="mono">${escapeHtml(selectedRaw.session.subjectId)} · ${escapeHtml(selectedRaw.session.sessionId)}</h2>
        <div style="font-size:0.76rem;color:var(--muted);">
          Arm: <strong>${escapeHtml(selectedRaw.session.arm)}</strong> · Study: <code>${escapeHtml(selectedRaw.session.studyId)}</code> · ${selectedRaw.events.length} events
        </div>
      </div>
      <div class="tabs">
        <button class="tab-btn ${state.activeTab === 'timeline' ? 'active' : ''}" data-tab="timeline" type="button">Unified Timeline</button>
        <button class="tab-btn ${state.activeTab === 'pii' ? 'active' : ''}" data-tab="pii" type="button">PII Scrub Preview</button>
        <button class="tab-btn ${state.activeTab === 'lsa' ? 'active' : ''}" data-tab="lsa" type="button">LSA z-Scores &amp; GSEQ</button>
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
        <h1>OpenDGBL-Kit · Local Browser Inspector &amp; Research Exporter</h1>
        <p>Zero-backend local workbench reading browser IndexedDB (<code>opendgbl_kit_v1</code>) or imported JSON bundles.</p>
      </div>
      <div class="toolbar">
        <button class="btn primary" id="btn-gen-demo" type="button" data-testid="btn-gen-demo" ${state.busy ? 'disabled' : ''}>
          Generate 15-Student Classroom Demo
        </button>
        <button class="btn" id="btn-refresh" type="button" ${state.busy ? 'disabled' : ''}>Refresh IndexedDB</button>
        <label class="btn file-label">
          Import JSON / Bundle
          <input id="input-import-file" type="file" accept=".json,application/json" />
        </label>
        <button class="btn ${state.confirmClear ? 'danger' : ''}" id="btn-clear-db" type="button" data-testid="btn-clear-db" ${state.sessions.length === 0 ? 'disabled' : ''}>
          ${state.confirmClear ? 'Click Again to Confirm Clear' : 'Clear Local DB'}
        </button>
      </div>
    </header>

    ${state.statusMessage ? `<div class="status-note" data-testid="status-note">${escapeHtml(state.statusMessage)}</div>` : ''}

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
    const file = fileInput.files?.[0];
    if (file) {
      void handleImportFile(file);
    }
  });

  document.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fmt = btn.dataset.export as
        | 'spss'
        | 'lsa_csv'
        | 'gseq'
        | 'ena'
        | 'ogd'
        | 'xapi'
        | 'bundle'
        | undefined;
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
}

void loadFromIndexedDB();
