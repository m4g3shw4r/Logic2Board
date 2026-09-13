import { compatibilityReport, discoverKiCad, executableCandidates } from "../../compatibility/src/kicad-capabilities.mjs";
import { validateStagedPcbWithKiCad } from "../../kicad-cli-adapter/src/pcb-validation.mjs";
import { previewMutation, applyMutation, rollbackMutation } from "../../transactions/src/service.mjs";
import { canonicalInput, canonicalRoots } from "../../transactions/src/path-policy.mjs";
import { emitTransactionEvidence } from "../../evidence/src/manifest.mjs";
import { runReadCommand } from "./service.mjs";

export const M0_COMMANDS = Object.freeze(["doctor", "compatibility", "inspect", "maturity", "validate", "preview", "apply", "rollback", "evidence"]);

const wrapped = (command, output, exitCode) => ({ output: { tool:"logic2board", command, ...output }, exitCode });
const progress = (context, command, stage, detail = null) => {
  if (typeof context.onProgress === "function") context.onProgress({ command, stage, detail, at: new Date().toISOString() });
};

export async function runM0Command(command, input = {}, context = {}) {
  if (!M0_COMMANDS.includes(command)) return wrapped(command, { outcome:"unsupported", message:"Unknown M0 command", maturity:"blocked" }, 2);
  progress(context, command, "started");
  try {
    if (command === "doctor") {
      progress(context, command, "discovering_kicad");
      const explicit = input.kicadCli ?? context.kicadCli;
      const candidates = explicit ? [explicit] : executableCandidates();
      const result = await discoverKiCad({ candidates });
      progress(context, command, "completed", result.selected ? "kicad_selected" : "kicad_unavailable");
      return wrapped(command, { selected:result.selected, attempts:result.attempts, diagnostics:result.diagnostics ?? [] }, result.selected ? 0 : 2);
    }
    if (command === "compatibility") {
      progress(context, command, "discovering_kicad");
      const explicit = input.kicadCli ?? context.kicadCli;
      const discovered = await discoverKiCad(explicit ? { candidates:[explicit] } : {});
      progress(context, command, "completed");
      return wrapped(command, compatibilityReport(discovered.selected), 0);
    }
    if (["inspect", "maturity", "validate"].includes(command)) {
      progress(context, command, "reading_project");
      const path = context.allowedRoots
        ? await canonicalInput(input.path, await canonicalRoots(context.allowedRoots))
        : input.path;
      const result = await runReadCommand(command, path);
      progress(context, command, "completed", result.exitCode === 0 ? "pass" : "findings");
      return { output:result.output, exitCode:result.exitCode };
    }
    let result;
    if (command === "preview") {
      progress(context, command, "building_preview");
      result = await previewMutation(input, context);
    }
    else if (command === "apply") {
      progress(context, command, "staging_candidate");
      const discovered = await discoverKiCad(context.kicadCli ? { candidates:[context.kicadCli] } : {});
      const selected = discovered.selected;
      const nativeValidate = selected?.capabilities.pcb_drc
        ? stage => validateStagedPcbWithKiCad({ executable:selected.executable, version:selected.version.normalized, source:stage })
        : undefined;
      progress(context, command, "applying_transaction");
      result = await applyMutation(input.planId, { ...context, nativeValidate });
    } else if (command === "rollback") {
      progress(context, command, "restoring_transaction");
      result = await rollbackMutation(input.transactionId, context);
    } else {
      progress(context, command, "writing_evidence");
      try { result = await emitTransactionEvidence(input.transactionId, context); }
      catch (error) { result = { outcome:"fail", message:error.message, maturity:"blocked" }; }
    }
    progress(context, command, "completed", result.outcome === "pass" ? "pass" : "findings");
    return wrapped(command, result, result.outcome === "pass" ? 0 : 2);
  } catch (error) {
    progress(context, command, "failed", error.message);
    return wrapped(command, { outcome:"fail", message:error.message, maturity:"blocked" }, 2);
  }
}
