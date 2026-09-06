# Security policy

## Reporting

Report suspected credentials, path-escape behavior, data loss, unsafe mutation, or product-data leakage privately to the repository owner. Do not open a public issue containing a secret, a private design, or a proof that modifies a project.

## Core controls

- All KiCad mutations default to preview.
- Apply operations require an explicit, immutable plan and allowed-root validation.
- Source files are staged and reopen-validated before atomic replacement.
- Evidence records inputs, tool versions, outputs, findings, and hashes.
- Secrets belong in local environment variables or a secret manager, never tracked files.
- Product repositories supply their own project profiles and evidence; they are not fixtures in Logic2Board.
- ERC, DRC, exports, and source matches are scoped evidence, not certification or safety approval.

## Supported reporting content

A useful report includes the Logic2Board commit, operating system, KiCad version, adapter capability report, operation plan, and sanitized evidence manifest.
