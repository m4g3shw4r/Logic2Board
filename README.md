# Logic2Board (L2B)

Logic2Board is a private, product-independent automation platform for KiCad engineering workflows.

The project will combine deterministic EDA operations, version-aware KiCad adapters, evidence-backed validation, and an AI-facing tool layer. The first delivery is governed by the one-week execution plan:

- [One-week execution plan](docs/ONE_WEEK_EXECUTION_PLAN_2026-09-06.md)

## Install and verify

Use Node 20 or later. The tracked lockfile is authoritative; lifecycle scripts
are disabled during installation.

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run verify:boundary
```

## MCP server

The product-neutral M0 MCP server runs over stdio and requires the trusted host
to supply every filesystem root at process startup:

```sh
node <logic2board-checkout>/apps/mcp-server/bin/l2b-mcp.mjs --allowed-root <project-root>
```

An MCP client configuration uses the same command and arguments:

```json
{
  "command": "node",
  "args": [
    "<logic2board-checkout>/apps/mcp-server/bin/l2b-mcp.mjs",
    "--allowed-root",
    "<project-root>"
  ]
}
```

Repeat `--allowed-root <project-root>` only when the host deliberately grants
another project root. An optional host-owned `--kicad-cli <executable>` selects
a controlled native CLI. Neither setting is an MCP tool argument: a client or
model cannot add roots, select processes, access the environment, or escape a
canonical root. Stdout is reserved for MCP protocol messages; diagnostics use
stderr.

## M1 local chat (provisional slices)

The provisional M1 foundation is a local terminal REPL. The model-facing
surface remains exactly six services: `doctor`, `compatibility`, `inspect`,
`maturity`, `validate`, and `preview`. A separate trusted local-human channel
now accepts exact-ID apply, evidence, and separately confirmed rollback for the
existing M0 transaction only. Providers never see those tools, commands, IDs,
or decisions. One explicit project root, provider, model, and session identity
are frozen. The built-in deterministic mock provider remains local, offline,
and default:

```sh
node apps/cli/bin/l2b.mjs chat --root fixtures/kicad/v10 --mock
```

See [the M1 local-chat foundation contract](docs/M1_LOCAL_CHAT_FOUNDATION.md)
and [trusted approval UX/threat model](docs/M1_APPROVAL_UX.md).
An optional, explicit OpenAI Responses adapter is also provisional; it is never
selected by an environment variable and requires both `--provider openai` and
`--model <explicit-model-id>`. See [its network, credential, and data-boundary
contract](docs/M1_OPENAI_PROVIDER.md). Privileged controls are interactive-only
in this slice; `--input`, piped stdin, and JSON mode never authorize them.

For the bounded CLI commands, add `--progress` to observe local stages on
stderr while the final machine-readable result remains on stdout:

```sh
node apps/cli/bin/l2b.mjs validate <board-path> --progress
node apps/cli/bin/l2b.mjs preview move_footprint --source <board-path> --reference R1 --x 12 --y 13 --root <project-root> --progress
```

Progress reports only stages reached by the shared local service, such as
project reading, preview construction, transaction staging, and completion.
It is not a claim that a complete board-generation workflow exists.

The current routing feasibility gate can run Freerouting against a disposable
Specctra design and record a session artifact. KiCad CLI 10.0.3 was tested
against a `.ses` file and refused it as an unknown import type, so the session
is not yet applied back to a KiCad PCB. Routing output must therefore remain
fixture evidence until a supported disposable import path is verified.
Both route and session-import results bind their input and output SHA-256
hashes so later evidence can detect changed designs, sessions, or candidates.

## Current status

The runnable MCP gate is implemented and locally verified for exactly the nine
M0 commands. CLI and MCP now invoke one shared application command service; the
transport contains only schemas, framing, and error translation. Release-tag
creation remains conditional on Windows/Ubuntu CI for the exact candidate
commit; disposable clean-clone verification passes. See [the blocker-closure report](docs/M0_MCP_BLOCKER_CLOSURE_2026-09-08.md), [Day 7 audit](docs/DAY7_M0_RELEASE_AUDIT_2026-09-13.md), [limitation register](docs/M0_LIMITATIONS.md), and [release notes](docs/M0_RELEASE_NOTES.md).

Day 5 added hash-bound, runtime evidence manifests for the Day 4 transaction slice. They record source/output hashes, tool and command provenance, native findings, waivers, semantic diff, and rollback reference; they detect stale committed outputs and remain `insufficient_evidence` for readiness. An optional external-engine seam is advisory-only and harmless when absent. Day 3 design intelligence remains read-only.

The only enabled mutation is provisional `move_footprint` support for synthetic KiCad PCB revision `20260206`; it is not a claim of general KiCad writing support or routed-connectivity preservation. Every mutation requires an explicit `--root`, preview, and the exact returned plan ID.

See [the Day 3 contract, usage, and limitations](docs/DAY3_DESIGN_INTELLIGENCE.md), [local Day 3 evidence](docs/evidence/DAY3_LOCAL_VERIFICATION_2026-09-07.md), [the Day 4 native follow-up](docs/DAY4_NATIVE_VERIFICATION_2026-09-08.md), and the [clean-room rehearsal](docs/M0_CLEAN_ROOM_REHEARSAL.md).

The long-term product is a [local terminal engineering chatbot with a Developer Knowledge Studio](docs/PRODUCT_ROADMAP_2026-09-07.md). Users provide exact local book or transcript files; Logic2Board builds reviewed, versioned knowledge packs without fetching source material. A [living open-source EDA ecosystem plan](docs/OPEN_SOURCE_EDA_ECOSYSTEM_2026-09-07.md) governs optional KiCad, automation, generation, simulation, routing, rendering, and interchange adapters.

## Core principles

- Detect capabilities instead of assuming a KiCad version.
- Preview every mutation and provide a recoverable transaction.
- Validate with the native KiCad installation whenever possible.
- Preserve unknown data and refuse unsafe lossy edits.
- Treat ERC, DRC, routing, manufacturing export, and safety review as distinct gates.
- Produce traceable evidence for every accepted operation.
- Keep product projects and confidential engineering inputs outside this repository.
- Never describe generated hardware as certified or manufacturing-ready without the required independent evidence.
