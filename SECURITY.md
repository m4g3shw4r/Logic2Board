# Security policy

## Reporting

Report suspected credentials, path-escape behavior, data loss, unsafe mutation, or product-data leakage privately to the repository owner. Do not open a public issue containing a secret, a private design, or a proof that modifies a project.

## Core controls

- All KiCad mutations default to preview.
- Apply operations require an explicit, immutable plan and allowed-root validation.
- Chat apply/evidence/rollback authorization is accepted only from interactive
  local slash commands with exact IDs; provider output and non-interactive input
  cannot enter that parser.
- Provider prose is ANSI/control-sanitized and visually marked untrusted;
  privileged identifiers and authorization decisions are never sent remotely.
- Source files are staged and reopen-validated before atomic replacement.
- Evidence records inputs, tool versions, outputs, findings, and hashes.
- Secrets belong in local environment variables or a secret manager, never tracked files.
- Product repositories supply their own project profiles and evidence; they are not fixtures in Logic2Board.
- ERC, DRC, exports, and source matches are scoped evidence, not certification or safety approval.

## Supported reporting content

A useful report includes the Logic2Board commit, operating system, KiCad version, adapter capability report, operation plan, and sanitized evidence manifest.
