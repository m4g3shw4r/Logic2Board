import assert from "node:assert/strict";
import test from "node:test";
import {
  compatibilityReport,
  declaredSupport,
  discoverKiCad,
  executableCandidates,
  parseKiCadVersion,
  probeKiCadCli
} from "../packages/compatibility/src/kicad-capabilities.mjs";

test("compatibility separates roadmap roles, synthetic evidence, and observed runtimes", () => {
  const report = compatibilityReport({
    version:{ major:10, normalized:"10.0.3" },
    capabilities:{ pcb_drc:true }
  });
  assert.equal(report.generations["10"].role,"primary");
  assert.equal(report.generations["10"].nativeRuntimeEvidence.state,"verified");
  assert.equal(report.generations["10"].nativeRuntimeEvidence.version,"10.0.3");
  assert.equal(report.generations["10"].mutation.maturity,"insufficient_evidence");
  for (const generation of ["6","7","8","9"])
    assert.equal(report.generations[generation].nativeRuntimeEvidence.state,"unknown");
});

test("parses KiCad semantic versions", () => {
  assert.deepEqual(parseKiCadVersion("Application: KiCad PCB Editor\nVersion: 10.0.3"), {
    major: 10, minor: 0, patch: 3, raw: "KiCad PCB Editor\nVersion: 10.0.3", normalized: "10.0.3"
  });
  assert.equal(parseKiCadVersion("10.0.3").normalized, "10.0.3");
  assert.equal(parseKiCadVersion("not KiCad"), null);
});

test("declares conservative support by generation", () => {
  assert.equal(declaredSupport({ major: 10 }).status, "primary");
  assert.equal(declaredSupport({ major: 8 }).mutation_policy, "preview_only_until_roundtrip_verified");
  assert.equal(declaredSupport({ major: 5 }).status, "unsupported");
});

test("prioritizes explicit CLI paths without fixed local defaults", () => {
  const candidates = executableCandidates({
    platform: "linux",
    environment: { L2B_KICAD_CLI: "/opt/kicad/bin/kicad-cli", PATH: "/usr/bin" }
  });
  assert.equal(candidates[0], "/opt/kicad/bin/kicad-cli");
  assert.ok(candidates.includes("/usr/bin/kicad-cli"));
});

test("probes detected CLI capabilities", async () => {
  const runner = async (_executable, args) => {
    if (args[0] === "--version") return { ok: true, stdout: "KiCad CLI 10.0.3", stderr: "" };
    return { ok: true, stdout: "sch erc\npcb drc\nsch export", stderr: "" };
  };
  const report = await probeKiCadCli("/test/kicad-cli", { runner });
  assert.equal(report.detected, true);
  assert.equal(report.capabilities.schematic_erc, true);
  assert.equal(report.capabilities.pcb_drc, true);
  assert.equal(report.capabilities.ipc_write, "requires_roundtrip_fixture");
});

test("default probe runner reports spawn and timeout failures as structured results", async () => {
  const report = await probeKiCadCli("/unavailable/kicad-cli");
  assert.equal(report.detected, false);
  assert.equal(report.diagnostics[0].code, "kicad_cli_unavailable");
});

test("reports unavailable CLI instead of guessing", async () => {
  const result = await discoverKiCad({
    candidates: ["/missing/kicad-cli"],
    exists: async () => { throw new Error("missing"); }
  });
  assert.equal(result.selected, null);
  assert.equal(result.diagnostics[0].code, "kicad_cli_not_found");
});

test("skips an unusable installation and selects the next viable CLI", async () => {
  const result = await discoverKiCad({
    candidates: ["/first/kicad-cli", "/second/kicad-cli"],
    exists: async () => undefined,
    runner: async (executable, args) => {
      if (executable.includes("first")) return { ok: false, stdout: "", stderr: "not runnable", error: null };
      if (args[0] === "--version") return { ok: true, stdout: "KiCad CLI 10.0.3", stderr: "" };
      return { ok: true, stdout: "", stderr: "" };
    }
  });
  assert.equal(result.selected.executable, "/second/kicad-cli");
  assert.deepEqual(result.attempts.map((attempt) => attempt.detected), [false, true]);
});
