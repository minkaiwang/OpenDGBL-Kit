# OpenDGBL-Kit Machine-Readable JSON Schemas (Draft 2020-12)

This directory contains formal **JSON Schema (Draft 2020-12)** contracts for the core OpenDGBL-Kit data interchange formats (`SCHEMA_VERSION = "0.1.0"`).

| Schema File | Validated Artifact | Produced By |
| :--- | :--- | :--- |
| `session-record.schema.json` | Single `SessionRecord` (`session` + `events[]` + `scaffoldAudit`) | `OpenDGBLClient`, `StorageAdapter.getSessionRecord()`, `exportAnonymizedBundle().sessions[i]` |
| `anonymized-bundle-manifest.schema.json` | `AnonymizedBundleManifest` (`manifest.json`) | `exportAnonymizedBundle().manifest` |
| `opengamedata-event.schema.json` | Single JSONL line (`OpenGameDataEvent`) | `exportOpenGameDataJSONL()` |

## Versioning & Backward Compatibility

All three schemas correspond to wire data contract `SCHEMA_VERSION = "0.1.0"`. New optional fields may be introduced in backward-compatible minor SDK releases while keeping existing required fields, enum values, and structural constraints stable.

## Validation Examples

### Python (`jsonschema`)

```python
import json
from pathlib import Path
from jsonschema import Draft202012Validator

manifest_schema = json.loads(Path("schemas/anonymized-bundle-manifest.schema.json").read_text())
manifest_data = json.loads(Path("datasets/sample-v0.1/manifest.json").read_text())
Draft202012Validator(manifest_schema).validate(manifest_data)
```

### Node.js (`ajv` 2020)

```js
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
const schema = JSON.parse(fs.readFileSync('schemas/session-record.schema.json', 'utf8'));
const validate = ajv.compile(schema);
```

### Automated Repository Verification

Every CI run validates live outputs from `OpenDGBLClient`, `ScaffoldEngine`, `exportAnonymizedBundle`, and `exportOpenGameDataJSONL` against all three schemas in `packages/exporters/tests/m11-fdr-coding-schemas.test.ts` (zero external runtime dependencies).
