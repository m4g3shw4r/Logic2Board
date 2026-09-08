import { access } from "node:fs/promises";
import { posix, win32 } from "node:path";
import { spawn } from "node:child_process";

const VERSION_PATTERN = /(?:KiCad|kicad-cli)[^0-9]*([0-9]+)\.([0-9]+)(?:\.([0-9]+))?/i;

export const GENERATION_POLICY = Object.freeze({
  10: { status: "primary", default_operations: ["inspect", "validate", "export", "ipc_read"] },
  9: { status: "secondary", default_operations: ["inspect", "validate", "export", "ipc_read"] },
  8: { status: "provisional", default_operations: ["inspect", "validate", "export"] },
  7: { status: "provisional", default_operations: ["inspect", "validate", "export"] },
  6: { status: "experimental", default_operations: ["inspect"] }
});

const FORMAT_EVIDENCE = Object.freeze({
  10: { pcb: ["20260206"], schematic: ["20260306"] },
  9: { pcb: ["20241229"], schematic: ["20250114"] },
  8: { pcb: ["20240108"], schematic: ["20231120"] },
  7: { pcb: ["20221018"], schematic: ["20230121"] },
  6: { pcb: ["20211014"], schematic: ["20211123"] }
});

export function compatibilityReport(selected = null) {
  const generations = {};
  for (const [generation, policy] of Object.entries(GENERATION_POLICY)) {
    const observed = selected?.version?.major === Number(generation);
    generations[generation] = {
      role: policy.status,
      evidenceState: "provisional",
      fileAdapterEvidence: {
        state: "provisional",
        scope: "synthetic_subset",
        revisions: FORMAT_EVIDENCE[generation]
      },
      nativeRuntimeEvidence: observed
        ? { state:"verified", version:selected.version.normalized, scope:"discovery_and_capability_probes", capabilities:selected.capabilities }
        : { state:"unknown", versions:[] },
      mutation: generation === "10"
        ? { state:"provisional", adapters:["kicad-pcb-20260206-move-footprint-v1"], maturity:"insufficient_evidence" }
        : { state:"unsupported", adapters:[] }
    };
  }
  generations.other = { role:"unsupported", evidenceState:"unsupported", nativeRuntimeEvidence:{ state:"unknown", versions:[] }, mutation:{ state:"unsupported", adapters:[] } };
  return {
    policy:"Roles describe roadmap priority, not verified compatibility. Native observations and synthetic file-adapter evidence are reported separately; operations require exact runtime and fixture proof.",
    generations
  };
}

export function parseKiCadVersion(output) {
  const text = String(output ?? "");
  const match = text.match(VERSION_PATTERN) ?? text.match(/^\s*([0-9]+)\.([0-9]+)(?:\.([0-9]+))?\s*$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3] ?? 0),
    raw: match[0].trim(),
    normalized: [match[1], match[2], match[3] ?? "0"].join(".")
  };
}

export function declaredSupport(version) {
  if (!version) {
    return {
      generation: null,
      status: "unknown",
      operations: [],
      mutation_policy: "unsupported_until_detected"
    };
  }
  const policy = GENERATION_POLICY[version.major];
  if (!policy) {
    return {
      generation: version.major,
      status: "unsupported",
      operations: [],
      mutation_policy: "read_only_import_only"
    };
  }
  return {
    generation: version.major,
    status: policy.status,
    operations: [...policy.default_operations],
    mutation_policy: "preview_only_until_roundtrip_verified"
  };
}

export function executableCandidates({ platform = process.platform, environment = process.env } = {}) {
  const names = platform === "win32" ? ["kicad-cli.exe", "kicad-cli"] : ["kicad-cli"];
  const targetPath = platform === "win32" ? win32 : posix;
  const result = [];

  for (const key of ["L2B_KICAD_CLI", "KICAD_CLI_PATH"]) {
    if (environment[key]) result.push(environment[key]);
  }

  const pathDelimiter = platform === "win32" ? ";" : ":";
  const pathEntries = String(environment.PATH ?? "").split(pathDelimiter).filter(Boolean);
  for (const directory of pathEntries) {
    for (const name of names) result.push(targetPath.join(directory, name));
  }

  if (platform === "win32" && environment.ProgramFiles) {
    result.push(targetPath.join(environment.ProgramFiles, "KiCad", "bin", "kicad-cli.exe"));
  }
  return [...new Set(result)];
}

export async function defaultRunner(executable, args, { timeoutMs = 15_000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try { child = spawn(executable, args, { shell:false, windowsHide:true }); }
    catch (error) { resolve({ ok:false, code:null, stdout:"", stderr:"", error:error.message, timed_out:false }); return; }
    let stdout = "", stderr = "", timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.once("error", error => { clearTimeout(timer); resolve({ ok:false, code:null, stdout, stderr, error:error.message, timed_out:false }); });
    child.once("close", code => { clearTimeout(timer); resolve({ ok:!timedOut && code === 0, code, stdout, stderr, error:null, timed_out:timedOut }); });
  });
}

export async function probeKiCadCli(executable, { runner = defaultRunner } = {}) {
  const versionResult = await runner(executable, ["--version"]);
  const version = versionResult.ok ? parseKiCadVersion(versionResult.stdout) : null;
  const support = declaredSupport(version);

  if (!versionResult.ok || !version) {
    return {
      executable,
      detected: false,
      version,
      support,
      capabilities: {},
      diagnostics: [{
        code: "kicad_cli_unavailable",
        message: versionResult.error || versionResult.stderr || "KiCad CLI did not return a parseable version."
      }]
    };
  }

  const [ercResult, drcResult, exportResult] = await Promise.all([
    runner(executable, ["sch", "erc", "--help"]),
    runner(executable, ["pcb", "drc", "--help"]),
    runner(executable, ["sch", "export", "--help"])
  ]);
  const capabilities = {
    inspect: true,
    validate: ercResult.ok || drcResult.ok,
    schematic_erc: ercResult.ok,
    pcb_drc: drcResult.ok,
    export: exportResult.ok,
    ipc_read: version.major >= 9 ? "requires_runtime_probe" : false,
    ipc_write: "requires_roundtrip_fixture",
    mutation: "preview_only_until_roundtrip_verified"
  };

  return {
    executable,
    detected: true,
    version,
    support,
    capabilities,
    diagnostics: []
  };
}

export async function discoverKiCad({ candidates = executableCandidates(), exists = access, runner = defaultRunner } = {}) {
  const attempts = [];
  for (const executable of candidates) {
    try {
      await exists(executable);
    } catch {
      attempts.push({ executable, found: false });
      continue;
    }
    const probe = await probeKiCadCli(executable, { runner });
    attempts.push({ executable, found: true, detected: probe.detected });
    if (probe.detected) return { selected: probe, attempts };
  }
  return {
    selected: null,
    attempts,
    diagnostics: [{
      code: "kicad_cli_not_found",
      message: "No runnable KiCad CLI was discovered. Set L2B_KICAD_CLI to an explicit executable path."
    }]
  };
}
