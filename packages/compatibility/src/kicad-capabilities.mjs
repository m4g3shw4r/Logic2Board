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

export function parseKiCadVersion(output) {
  const text = String(output ?? "");\n  const match = text.match(VERSION_PATTERN) ?? text.match(/^\\s*([0-9]+)\\.([0-9]+)(?:\\.([0-9]+))?\\s*$/);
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
    const child = spawn(executable, args, { shell: false, windowsHide: true });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.once("error", (error) => {
      clearTimeout(timer);
      resolve({ ok: false, code: null, stdout, stderr, error: error.message, timed_out: false });
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: !timedOut && code === 0, code, stdout, stderr, error: null, timed_out: timedOut });
    });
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

  const helpResult = await runner(executable, ["--help"]);
  const help = [helpResult.stdout, helpResult.stderr].join("\n").toLowerCase();
  const has = (value) => help.includes(value);
  const capabilities = {
    inspect: true,
    validate: has("erc") || has("drc"),
    schematic_erc: has("erc"),
    pcb_drc: has("drc"),
    export: has("export"),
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
    diagnostics: helpResult.ok ? [] : [{
      code: "kicad_cli_help_unavailable",
      message: helpResult.error || helpResult.stderr || "Capabilities are limited to version policy because help probing failed."
    }]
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
