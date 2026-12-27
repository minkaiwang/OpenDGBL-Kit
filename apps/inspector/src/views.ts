import type {
  DatasetIntegrityReport,
  ENAAdjacencyResult,
  ENAArmContrast,
  ENAArmNetwork,
  ENAContrastEdge,
} from '@opendgbl/exporters';

export type LSALagOption = 1 | 2 | 3;

export interface LSAViewControlsState {
  lag: LSALagOption;
  collapseConsecutiveDuplicates: boolean;
}

export function normalizeLSALag(raw: number): LSALagOption {
  if (raw === 2) {
    return 2;
  }
  if (raw === 3) {
    return 3;
  }
  return 1;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function abbreviateCode(code: string): string {
  if (code.length <= 18) {
    return code;
  }
  return `${code.slice(0, 16)}…`;
}

interface NodePosition {
  code: string;
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
}

function computeCircularLayout(
  codes: readonly string[],
  width: number,
  height: number,
  radius: number,
): NodePosition[] {
  const cx = width / 2;
  const cy = height / 2;
  const n = Math.max(1, codes.length);
  return codes.map((code, idx) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * idx) / n;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = cx + radius * cos;
    const y = cy + radius * sin;
    const labelOffset = radius + 24;
    const labelX = cx + labelOffset * cos;
    const labelY = cy + labelOffset * sin + 4;
    const anchor: 'start' | 'middle' | 'end' =
      cos > 0.22 ? 'start' : cos < -0.22 ? 'end' : 'middle';
    return { code, x, y, labelX, labelY, anchor };
  });
}

/**
 * Resolves a directional contrast (`armA - armB`) from `ENAAdjacencyResult.contrasts`
 * regardless of alphabetical ordering of `armA` and `armB`.
 */
export function resolveENAArmContrast(
  ena: ENAAdjacencyResult,
  armA: string,
  armB: string,
): ENAArmContrast | null {
  if (!armA || !armB || armA === armB) {
    return null;
  }
  const direct = ena.contrasts[`${armA}_vs_${armB}`];
  if (direct) {
    return direct;
  }
  const reversed = ena.contrasts[`${armB}_vs_${armA}`];
  if (!reversed) {
    return null;
  }
  const flip = (e: ENAContrastEdge): ENAContrastEdge => ({
    source: e.source,
    target: e.target,
    weightA: e.weightB,
    weightB: e.weightA,
    diff: Math.round(-e.diff * 10000) / 10000,
  });
  return {
    armA,
    armB,
    topDifferences: reversed.topDifferences.map(flip),
    allDifferences: reversed.allDifferences.map(flip),
  };
}

/**
 * Renders an accessible native SVG epistemic network for a single experimental arm
 * using circular layout, node radii scaled by `nodeStrengths`, and edge width/opacity
 * scaled by L2 sphere-normalized co-occurrence weights.
 */
export function renderENANetworkSvg(
  network: ENAArmNetwork,
  codes: readonly string[],
): string {
  const width = 480;
  const height = 350;
  const radius = 110;

  if (codes.length === 0) {
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Empty ENA network" class="ena-svg">
      <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#64748b" font-size="13">No coded events available for ENA.</text>
    </svg>`;
  }

  const positions = computeCircularLayout(codes, width, height, radius);
  const posByCode = new Map(positions.map((p) => [p.code, p]));
  const maxWeight = Math.max(
    0.0001,
    ...network.edges.map((e) => e.weight),
  );
  const maxStrength = Math.max(
    0.0001,
    ...codes.map((c) => network.nodeStrengths[c] ?? 0),
  );

  const edgeLines = network.edges
    .filter((e) => e.weight > 0.0001)
    .map((e) => {
      const p1 = posByCode.get(e.source);
      const p2 = posByCode.get(e.target);
      if (!p1 || !p2) {
        return '';
      }
      const norm = e.weight / maxWeight;
      const strokeWidth = (1.2 + norm * 6.8).toFixed(2);
      const opacity = (0.22 + norm * 0.73).toFixed(2);
      return `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="#0f766e" stroke-width="${strokeWidth}" stroke-opacity="${opacity}" stroke-linecap="round"><title>${escapeHtml(e.source)} ↔ ${escapeHtml(e.target)}: ${e.weight.toFixed(4)} (raw=${e.rawTotal})</title></line>`;
    })
    .join('');

  const nodeCircles = positions
    .map((p) => {
      const strength = network.nodeStrengths[p.code] ?? 0;
      const r = (9 + (strength / maxStrength) * 11).toFixed(1);
      return `<g class="ena-node">
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="#0f172a" stroke="#5eead4" stroke-width="2">
          <title>${escapeHtml(p.code)} (strength=${strength.toFixed(4)})</title>
        </circle>
        <text x="${p.labelX.toFixed(1)}" y="${p.labelY.toFixed(1)}" text-anchor="${p.anchor}" fill="#0f172a" font-size="10.5" font-weight="600">${escapeHtml(abbreviateCode(p.code))}</text>
      </g>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="ENA Epistemic Network for arm ${escapeHtml(network.arm)}" class="ena-svg" data-testid="ena-single-svg">
    <rect x="0" y="0" width="${width}" height="${height}" fill="#f8fafc" rx="8" />
    <g class="ena-edges">${edgeLines}</g>
    <g class="ena-nodes">${nodeCircles}</g>
  </svg>`;
}

/**
 * Renders an accessible diverging two-color native SVG contrast network comparing
 * `armA` minus `armB` (Teal `#0f766e` for `armA > armB`, Orange `#ea580c` for `armB > armA`).
 */
export function renderENAContrastSvg(
  contrast: ENAArmContrast,
  codes: readonly string[],
  byArm: Record<string, ENAArmNetwork>,
): string {
  const width = 480;
  const height = 350;
  const radius = 110;

  if (codes.length === 0) {
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Empty ENA contrast network" class="ena-svg">
      <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#64748b" font-size="13">No codes available for contrast.</text>
    </svg>`;
  }

  const positions = computeCircularLayout(codes, width, height, radius);
  const posByCode = new Map(positions.map((p) => [p.code, p]));
  const nonZeroDiffs = contrast.allDifferences.filter((e) => Math.abs(e.diff) > 0.0001);
  const maxAbsDiff = Math.max(0.0001, ...nonZeroDiffs.map((e) => Math.abs(e.diff)));

  const netA = byArm[contrast.armA];
  const netB = byArm[contrast.armB];
  const avgStrength = (c: string): number =>
    ((netA?.nodeStrengths[c] ?? 0) + (netB?.nodeStrengths[c] ?? 0)) / 2;
  const maxStrength = Math.max(0.0001, ...codes.map(avgStrength));

  const edgeLines = nonZeroDiffs
    .map((e) => {
      const p1 = posByCode.get(e.source);
      const p2 = posByCode.get(e.target);
      if (!p1 || !p2) {
        return '';
      }
      const mag = Math.abs(e.diff) / maxAbsDiff;
      const strokeWidth = (1.3 + mag * 7.0).toFixed(2);
      const opacity = (0.26 + mag * 0.72).toFixed(2);
      const color = e.diff >= 0 ? '#0f766e' : '#ea580c';
      const sign = e.diff >= 0 ? '+' : '';
      return `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="${color}" stroke-width="${strokeWidth}" stroke-opacity="${opacity}" stroke-linecap="round"><title>${escapeHtml(e.source)} ↔ ${escapeHtml(e.target)}: ${sign}${e.diff.toFixed(4)} (${escapeHtml(contrast.armA)}=${e.weightA.toFixed(4)}, ${escapeHtml(contrast.armB)}=${e.weightB.toFixed(4)})</title></line>`;
    })
    .join('');

  const nodeCircles = positions
    .map((p) => {
      const s = avgStrength(p.code);
      const r = (8.5 + (s / maxStrength) * 9.5).toFixed(1);
      return `<g class="ena-node">
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="#1e293b" stroke="#cbd5e1" stroke-width="2">
          <title>${escapeHtml(p.code)} (mean strength=${s.toFixed(4)})</title>
        </circle>
        <text x="${p.labelX.toFixed(1)}" y="${p.labelY.toFixed(1)}" text-anchor="${p.anchor}" fill="#0f172a" font-size="10.5" font-weight="600">${escapeHtml(abbreviateCode(p.code))}</text>
      </g>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="ENA Contrast Network ${escapeHtml(contrast.armA)} vs ${escapeHtml(contrast.armB)}" class="ena-svg" data-testid="ena-contrast-svg">
    <rect x="0" y="0" width="${width}" height="${height}" fill="#f8fafc" rx="8" />
    <g class="ena-edges">${edgeLines}</g>
    <g class="ena-nodes">${nodeCircles}</g>
  </svg>`;
}

/**
 * Renders the RCT Data Quality & Internal Validity Audit tab view directly from
 * `auditDatasetIntegrity(sessions)`.
 */
export function renderIntegrityAuditView(report: DatasetIntegrityReport): string {
  const statusPillClass =
    report.overallStatus === 'pass'
      ? 'ok'
      : report.overallStatus === 'warn'
        ? 'warn'
        : 'danger';

  const severityOrder: Record<'error' | 'warn' | 'info', number> = {
    error: 0,
    warn: 1,
    info: 2,
  };
  const sortedIssues = [...report.issues].sort(
    (a, b) => severityOrder[a.severity] - severityOrder[b.severity],
  );

  const armAttritionRows = Object.values(report.attritionByArm);

  return `<div data-testid="integrity-panel">
    <div class="integrity-header">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
          <span class="pill ${statusPillClass} status-badge-lg" data-testid="integrity-status-badge">
            RCT INTEGRITY: ${report.overallStatus.toUpperCase()}
          </span>
          <span class="pill mono">Sessions: ${report.timelineChecks.totalSessions}</span>
          <span class="pill mono">Events: ${report.timelineChecks.totalEvents}</span>
          <span class="pill ${report.armBalance.balanced ? 'ok' : 'warn'}" data-testid="integrity-chi2">
            Arm Balance: χ²(${report.armBalance.df}) = ${report.armBalance.chiSquare.toFixed(2)}, p = ${report.armBalance.pValue.toFixed(4)}
          </span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button class="btn small" id="btn-dl-integrity-md" data-testid="btn-dl-integrity-md" type="button">
            Download Integrity Report (.md)
          </button>
          <button class="btn small" id="btn-dl-integrity-json" data-testid="btn-dl-integrity-json" type="button">
            Download Integrity Report (.json)
          </button>
        </div>
      </div>
    </div>

    <div class="audit-cards-grid">
      <div class="audit-mini-card">
        <div class="label">Timeline Monotonicity</div>
        <div class="val">${report.timelineChecks.sessionsWithTimelineIssues === 0 ? 'Clean' : `${report.timelineChecks.sessionsWithTimelineIssues} session(s)`}</div>
        <div class="sub mono">
          nonMonotonic=${report.timelineChecks.nonMonotonicSeqCount} · dupSeq=${report.timelineChecks.duplicateSeqCount} · gaps=${report.timelineChecks.seqGapCount} · backTime=${report.timelineChecks.backwardTimestampCount}
        </div>
      </div>

      <div class="audit-mini-card" data-testid="integrity-attrition">
        <div class="label">WWC Attrition Check</div>
        <div class="val">Δ ${(report.maxDifferentialAttrition * 100).toFixed(1)}%</div>
        <div class="sub">
          Max differential attrition across arms · Overall attrition: ${(report.overallAttritionRate * 100).toFixed(1)}%
        </div>
      </div>

      <div class="audit-mini-card">
        <div class="label">Behavior Coding Coverage</div>
        <div class="val">${((1 - report.codingCoverage.uncodedEventRate) * 100).toFixed(1)}%</div>
        <div class="sub mono">
          coded=${report.codingCoverage.codedEvents}/${report.codingCoverage.totalAnalyzableEvents} · uncoded=${report.codingCoverage.uncodedEvents}
        </div>
      </div>

      <div class="audit-mini-card" data-testid="integrity-fidelity-gate">
        <div class="label">Fidelity &amp; Privacy Gate</div>
        <div class="val">${report.fidelityAndPrivacy.protocolDeviationCount === 0 && report.fidelityAndPrivacy.subjectArmConflictCount === 0 && report.fidelityAndPrivacy.remainingPIIHitCount === 0 ? 'Clean' : 'Action Needed'}</div>
        <div class="sub mono">
          deviations=${report.fidelityAndPrivacy.protocolDeviationCount} · armConflicts=${report.fidelityAndPrivacy.subjectArmConflictCount} · defaultSalt=${report.fidelityAndPrivacy.defaultStudySaltSessionCount} · rawPII=${report.fidelityAndPrivacy.remainingPIIHitCount}
        </div>
      </div>
    </div>

    <h3 class="section-subhead">Per-Arm Completion &amp; WWC Differential Attrition</h3>
    <table>
      <thead>
        <tr>
          <th>Arm</th>
          <th>Started</th>
          <th>Completed</th>
          <th>Pre-Survey</th>
          <th>Post-Survey</th>
          <th>Delayed</th>
          <th>Completion Rate</th>
          <th>Attrition Rate</th>
        </tr>
      </thead>
      <tbody>
        ${
          armAttritionRows.length > 0
            ? armAttritionRows
                .map(
                  (row) => `<tr>
                    <td><span class="pill arm-${escapeHtml(row.arm)}">${escapeHtml(row.arm)}</span></td>
                    <td class="mono">${row.started}</td>
                    <td class="mono">${row.completed}</td>
                    <td class="mono">${row.hasPreSurvey}</td>
                    <td class="mono">${row.hasPostSurvey}</td>
                    <td class="mono">${row.hasDelayedSurvey}</td>
                    <td class="mono">${(row.completionRate * 100).toFixed(1)}%</td>
                    <td class="mono">${(row.attritionRate * 100).toFixed(1)}%</td>
                  </tr>`,
                )
                .join('')
            : '<tr><td colspan="8" style="color:var(--muted);">No arm records loaded.</td></tr>'
        }
      </tbody>
    </table>

    <h3 class="section-subhead">Audit Findings &amp; Internal Validity Issues (${sortedIssues.length})</h3>
    <div class="issues-list" data-testid="integrity-issues-list">
      ${
        sortedIssues.length === 0
          ? '<div class="issue-row ok"><strong>PASS:</strong> Zero timeline, attrition, randomization balance, coding, contamination, or PII issues detected.</div>'
          : sortedIssues
              .map((iss) => {
                const cls =
                  iss.severity === 'error' ? 'danger' : iss.severity === 'warn' ? 'warn' : 'info';
                return `<div class="issue-row ${cls}">
                  <span class="pill ${cls === 'info' ? '' : cls}">${iss.severity.toUpperCase()}</span>
                  <code class="mono">${escapeHtml(iss.code)}</code>
                  <span>${escapeHtml(iss.message)}</span>
                </div>`;
              })
              .join('')
      }
    </div>
  </div>`;
}

/**
 * Formats a `DatasetIntegrityReport` as a clean, publication-ready Markdown audit report
 * for archival in paper supplements or lab QA notebooks.
 */
export function renderIntegrityAuditMarkdown(report: DatasetIntegrityReport): string {
  const severityOrder: Record<'error' | 'warn' | 'info', number> = {
    error: 0,
    warn: 1,
    info: 2,
  };
  const sortedIssues = [...report.issues].sort(
    (a, b) => severityOrder[a.severity] - severityOrder[b.severity],
  );
  const armRows = Object.values(report.attritionByArm);

  const lines: string[] = [
    '# OpenDGBL-Kit RCT Data Quality & Internal Validity Audit Report',
    '',
    `- **Overall Status**: **${report.overallStatus.toUpperCase()}**`,
    `- **Sessions / Events**: ${report.timelineChecks.totalSessions} sessions · ${report.timelineChecks.totalEvents} events`,
    `- **Arm Balance (Pearson χ²)**: χ²(${report.armBalance.df}) = ${report.armBalance.chiSquare.toFixed(4)}, p = ${report.armBalance.pValue.toFixed(6)} (${report.armBalance.balanced ? 'Balanced' : 'Imbalanced'})`,
    `- **WWC Attrition**: Overall = ${(report.overallAttritionRate * 100).toFixed(1)}% · Max Differential = ${(report.maxDifferentialAttrition * 100).toFixed(1)}%`,
    `- **Behavior Coding Coverage**: ${report.codingCoverage.codedEvents}/${report.codingCoverage.totalAnalyzableEvents} coded (${((1 - report.codingCoverage.uncodedEventRate) * 100).toFixed(1)}%)`,
    `- **Fidelity & Privacy Gate**: protocolDeviations=${report.fidelityAndPrivacy.protocolDeviationCount}, subjectArmConflicts=${report.fidelityAndPrivacy.subjectArmConflictCount}, defaultStudySaltSessions=${report.fidelityAndPrivacy.defaultStudySaltSessionCount}, remainingPIIHits=${report.fidelityAndPrivacy.remainingPIIHitCount}`,
    '',
    '## Timeline Monotonicity Checks',
    `- Non-monotonic seq transitions: ${report.timelineChecks.nonMonotonicSeqCount}`,
    `- Duplicate seq numbers: ${report.timelineChecks.duplicateSeqCount}`,
    `- Sequence numbering gaps: ${report.timelineChecks.seqGapCount}`,
    `- Backward timestamp regressions: ${report.timelineChecks.backwardTimestampCount}`,
    '',
    '## Per-Arm Completion & WWC Attrition',
    '',
    '| Arm | Started | Completed | Pre | Post | Delayed | Completion Rate | Attrition Rate |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
  ];

  for (const row of armRows) {
    lines.push(
      `| \`${row.arm}\` | ${row.started} | ${row.completed} | ${row.hasPreSurvey} | ${row.hasPostSurvey} | ${row.hasDelayedSurvey} | ${(row.completionRate * 100).toFixed(1)}% | ${(row.attritionRate * 100).toFixed(1)}% |`,
    );
  }

  lines.push('', `## Audit Findings (${sortedIssues.length})`, '');
  if (sortedIssues.length === 0) {
    lines.push('- **PASS**: Zero timeline, attrition, arm balance, coding, contamination, or PII issues detected.');
  } else {
    for (const iss of sortedIssues) {
      lines.push(`- **[${iss.severity.toUpperCase()}]** \`${iss.code}\`: ${iss.message}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}
