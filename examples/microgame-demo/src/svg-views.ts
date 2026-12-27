import type { LevelId } from './puzzles.js';

/**
 * Pure numeric SVG lab viewport renderers (zero untrusted string interpolation).
 */
export function renderLevelSvg(levelId: LevelId, values: Record<string, number>): string {
  if (levelId === 'level_1_optics') {
    const angle = clamp(values.angle ?? 25, 15, 75);
    const mx = 220;
    const my = 140;
    const rad = (angle * Math.PI) / 180;
    // Mirror segment centered at (mx, my)
    const mirrorLen = 46;
    const x1 = mx - Math.cos(rad) * mirrorLen;
    const y1 = my + Math.sin(rad) * mirrorLen;
    const x2 = mx + Math.cos(rad) * mirrorLen;
    const y2 = my - Math.sin(rad) * mirrorLen;

    // Incoming ray from left (20, my) -> (mx, my); reflected ray leaves at angle (2*angle) upward from +x
    const exitRad = ((180 - 2 * angle) * Math.PI) / 180;
    const rayLen = 130;
    const rx = mx - Math.cos(exitRad) * rayLen;
    const ry = my - Math.sin(exitRad) * rayLen;
    const isHit = Math.abs(angle - 45) <= 2;

    return `<svg viewBox="0 0 440 200" role="img" aria-label="Solar mirror ray diagram">
      <rect x="0" y="0" width="440" height="200" fill="#0f172a" />
      <rect x="192" y="10" width="56" height="16" rx="4" fill="${isHit ? '#22c55e' : '#334155'}" stroke="#94a3b8" />
      <text x="220" y="21" text-anchor="middle" fill="#f8fafc" font-size="9" font-family="monospace">SENSOR</text>
      <rect x="12" y="130" width="32" height="20" rx="4" fill="#f59e0b" />
      <text x="28" y="143" text-anchor="middle" fill="#0f172a" font-size="8" font-weight="700" font-family="monospace">SUN</text>
      <line x1="44" y1="${my}" x2="${mx}" y2="${my}" stroke="#fbbf24" stroke-width="3" />
      <line x1="${mx}" y1="${my}" x2="${rx.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${isHit ? '#4ade80' : '#fbbf24'}" stroke-width="3" stroke-dasharray="${isHit ? 'none' : '6 4'}" />
      <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#38bdf8" stroke-width="6" stroke-linecap="round" />
      <circle cx="${mx}" cy="${my}" r="4" fill="#f8fafc" />
      <text x="16" y="24" fill="#cbd5e1" font-size="11" font-family="monospace">Mirror tilt: ${angle.toFixed(0)} deg</text>
      <text x="16" y="40" fill="#94a3b8" font-size="10" font-family="monospace">Deflection: ${(angle * 2).toFixed(0)} deg (Goal: 90 deg)</text>
    </svg>`;
  }

  if (levelId === 'level_2_photosynthesis') {
    const light = clamp(values.light ?? 30, 10, 100);
    const co2 = clamp(values.co2 ?? 25, 10, 100);
    const dLight = (light - 70) / 32;
    const dCo2 = (co2 - 60) / 35;
    const rate = Math.max(0, Math.min(100, Math.round(100 * Math.exp(-(dLight * dLight + dCo2 * dCo2)))));
    const bubbleCount = Math.max(1, Math.round(rate / 12));
    const stressed = light > 80;
    const bubbles: string[] = [];
    for (let i = 0; i < bubbleCount; i += 1) {
      const bx = 175 + ((i * 23) % 90);
      const by = 148 - ((i * 19 + 12) % 90);
      const r = 3 + (i % 3);
      bubbles.push(`<circle cx="${bx}" cy="${by}" r="${r}" fill="#38bdf8" fill-opacity="0.8" />`);
    }
    const barHeight = Math.round((rate / 100) * 120);
    return `<svg viewBox="0 0 440 200" role="img" aria-label="Leaf oxygen production chamber">
      <rect x="0" y="0" width="440" height="200" fill="#0f172a" />
      <circle cx="72" cy="54" r="${12 + Math.round(light / 10)}" fill="${stressed ? '#ef4444' : '#fde047'}" fill-opacity="${(0.25 + light / 140).toFixed(2)}" />
      <circle cx="72" cy="54" r="10" fill="${stressed ? '#f87171' : '#facc15'}" />
      <text x="72" y="96" text-anchor="middle" fill="#e2e8f0" font-size="10" font-family="monospace">LAMP ${light}%</text>
      <rect x="148" y="34" width="144" height="136" rx="12" fill="#0c4a6e" fill-opacity="0.45" stroke="#38bdf8" stroke-width="2" />
      <ellipse cx="220" cy="144" rx="44" ry="14" fill="${stressed ? '#a16207' : '#22c55e'}" />
      ${bubbles.join('')}
      <text x="220" y="186" text-anchor="middle" fill="#94a3b8" font-size="10" font-family="monospace">CO2 SUPPLY: ${co2}%</text>
      <rect x="346" y="40" width="28" height="120" rx="4" fill="#1e293b" stroke="#64748b" />
      <rect x="346" y="${160 - barHeight}" width="28" height="${barHeight}" rx="4" fill="${rate >= 92 ? '#22c55e' : '#38bdf8'}" />
      <text x="360" y="28" text-anchor="middle" fill="#f8fafc" font-size="10" font-family="monospace">O2 ${rate}%</text>
    </svg>`;
  }

  // Level 3: Ohm's Law Circuit
  const r = clamp(values.resistance ?? 12, 1, 20);
  const current = 12 / r;
  const solved = Math.abs(current - 2.0) <= 0.15;
  const over = current > 2.15;
  const gaugeColor = solved ? '#22c55e' : over ? '#ef4444' : '#38bdf8';

  return `<svg viewBox="0 0 440 200" role="img" aria-label="Solar DC circuit schematic">
    <rect x="0" y="0" width="440" height="200" fill="#0f172a" />
    <rect x="64" y="44" width="312" height="112" rx="8" fill="none" stroke="${gaugeColor}" stroke-width="3" />
    <rect x="44" y="74" width="40" height="52" rx="6" fill="#1e293b" stroke="#f59e0b" stroke-width="2" />
    <text x="64" y="104" text-anchor="middle" fill="#fbbf24" font-size="11" font-weight="700" font-family="monospace">12V</text>
    <rect x="176" y="28" width="88" height="32" rx="6" fill="#1e293b" stroke="#94a3b8" stroke-width="2" />
    <text x="220" y="48" text-anchor="middle" fill="#f8fafc" font-size="11" font-family="monospace">R = ${r} Ω</text>
    <circle cx="376" cy="100" r="28" fill="#1e293b" stroke="${gaugeColor}" stroke-width="3" />
    <text x="376" y="96" text-anchor="middle" fill="${gaugeColor}" font-size="11" font-weight="700" font-family="monospace">${current.toFixed(2)}A</text>
    <text x="376" y="110" text-anchor="middle" fill="#94a3b8" font-size="8" font-family="monospace">TARGET 2.0A</text>
    <text x="220" y="178" text-anchor="middle" fill="#cbd5e1" font-size="10" font-family="monospace">Ohm's Law: I = V / R  ${over ? '· OVERCURRENT' : solved ? '· BALANCED' : '· UNDERCURRENT'}</text>
  </svg>`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
