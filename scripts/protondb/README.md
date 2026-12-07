# ProtonDB import pipeline

Three modules, two entrypoints:

```text
shared.ts    pure validation/conversion: archive names, report conversion, artifact schemas, limits
preview.ts   read side: resolve | preview (parse untrusted archive -> sanitized JSONL + manifest)
import.ts    write side: import (verified JSONL -> D1; never loads preview/tar code)
```

Commands:

```sh
bun scripts/protondb/preview.ts resolve <filename-or-official-link>
bun scripts/protondb/preview.ts preview <archive.tar.gz> [manifest.json]
bun scripts/protondb/import.ts <archive.tar.gz> <manifest.json>
```

`preview.ts preview` writes `protondb-preview.jsonl` plus a hashed manifest. `import.ts` verifies the manifest/archive/JSONL hashes and imports in retry-safe batches.

## Trust boundary

The workflow keeps two separate jobs:

1. **preview** parses the untrusted archive with a read-only D1 token and emits a sanitized JSONL artifact + hashed manifest.
2. **import** consumes only that sanitized artifact with the write token after verifying hashes.

`import.ts` imports `shared.ts` only — it does not import `preview.ts` or the tar parser. Do not merge preview and import into one job/module: that would put the write token back in the process that handles the untrusted archive.

## Retry / idempotency

`import_runs` records the archive hash and progress. A failed import resumes from the recorded count, and an archive already marked `complete`/`ok` is skipped.
