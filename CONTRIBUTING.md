# Contributing to OpenDGBL-Kit

Thank you for your interest in contributing to **OpenDGBL-Kit**! We welcome bug reports, exporter improvements, domain adapters, game-engine bridges, and documentation enhancements from the DGBL, learning analytics, and educational technology communities.

## Prerequisites
- **Node.js** `>= 20` (tested on Node 24)
- **pnpm** `>= 9` (tested on pnpm 10)
- Optional for Python reproducibility scripts: **Python** `>= 3.11` (`pip install -r analysis/python/requirements.txt`)

## Local Development Workflow

```bash
# Install workspace devDependencies
pnpm install

# Run full typecheck, unit/E2E tests, and production builds across all packages
pnpm -r typecheck && pnpm -r test && pnpm -r build

# Build the unified same-origin static bundle (dist-site/ -> /demo/ + /inspector/)
pnpm run build:site

# Regenerate the deterministic N=90 synthetic benchmark dataset
pnpm run dataset:generate

# Run Python reproducible analysis verification
python analysis/python/run_analysis.py
```

## Engineering Contracts (Non-Negotiable)
1. **Zero Runtime Dependencies in Core Packages**: `packages/core`, `packages/scaffold`, and `packages/exporters` must keep **zero third-party runtime npm dependencies** (pure TypeScript + standard Web APIs only; internal `workspace:*` references and root `devDependencies` are allowed).
2. **Strict TypeScript**: Keep `strict: true` with zero `any` in public APIs and package `src/` files.
3. **Privacy by Design**: Never log real names, emails, or raw student numbers as `subjectId`. Any new free-text field exported by default must pass through `scrubObjectPII` inside `exportAnonymizedBundle`.
4. **Academic Integrity**: Never commit real human participant data or fabricate empirical study claims. Demo and benchmark datasets must be clearly labeled synthetic.
5. **Browser Tests on Windows**: When running headless Playwright on Windows, explicitly pass `channel: 'chromium'` or `channel: 'chrome'` (avoid `chrome-headless-shell.exe`) and terminate all spawned dev servers/browsers before exit.

## Pull Request Checklist
- [ ] All workspace checks pass: `pnpm -r typecheck && pnpm -r test && pnpm -r build`
- [ ] New behavior is covered by focused Vitest unit/integration tests
- [ ] Public code, comments, types, and docs are written in clear English
- [ ] `CHANGELOG.md` updated for user-facing changes
