# Security & Research Privacy Policy

OpenDGBL-Kit is designed for classroom and clinical Digital Game-Based Learning (DGBL) research, including studies that may involve **K-12 students, minors, or healthcare trainees**. We treat both software security vulnerabilities and **PII redaction / anonymization bypasses** as high-priority issues.

## Scope of Security & Privacy Reports
Please report:
- Any bypass or false negative in `redactPII`, `scrubObjectPII`, `detectPII`, or `exportAnonymizedBundle` that allows raw personal identifiers (emails, phone numbers, national/student IDs, names, or `scaffoldAudit.rawResponse` leakage) to survive export.
- Spoiler-guardrail bypasses or cross-arm leakage (`control` receiving unintended LLM calls or hints).
- XSS / HTML injection risks in `apps/inspector` or `examples/microgame-demo`.
- Accidental persistence or transmission of BYO LLM API keys.

## Reporting a Vulnerability or Privacy Defect
**Do NOT post real student, patient, or participant data in public GitHub Issues or Pull Requests.**

1. Use **GitHub Security Advisories** ("Report a vulnerability" under the repository's **Security** tab) when reporting privately.
2. Include a minimal **synthetic** reproduction payload (e.g., `alice.test@example.invalid`, fake phone `13800000000`), affected package/version, and expected vs. observed output.
3. Maintainers aim to acknowledge private reports within **72 hours** and ship regression tests alongside every security or PII-scrubber fix.

## Deployment Guidance for Researchers
- **BYO LLM API Keys**: Never hardcode API keys in client-side static bundles or public GitHub Pages deployments. For production classroom studies using `OpenAICompatibleProvider`, route requests through an institutional proxy endpoint or hold session-only keys strictly in memory.
- **IRB & Local Privacy Laws**: Built-in regex/heuristic PII scrubbers reduce accidental free-text disclosure but are not a substitute for IRB-approved consent, custom domain `piiRules` (see `examples/pharmacy-adapter`), and manual spot-checks in `apps/inspector` prior to dataset publication.
