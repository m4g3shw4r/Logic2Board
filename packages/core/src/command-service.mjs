import { compatibilityReport, discoverKiCad, executableCandidates } from "../../compatibility/src/kicad-capabilities.mjs";
import { validateStagedPcbWithKiCad } from "../../kicad-cli-adapter/src/pcb-validation.mjs";
import { previewMutation, applyMutation, rollbackMutation } from "../../transactions/src/service.mjs";
import { canonicalInput, canonicalRoots } from "../../transactions/src/path-policy.mjs";
import { emitTransactionEvidence } from "../../evidence/src/manifest.mjs";
import { runReadCommand } from "./service.mjs";

export const M0_COMMANDS = Object.freeze(["doctor", "compatibility", "inspect", "maturity", "validate", "preview", "apply", "rollback", "evidence"]);

const wrapped = (command, output, exitCode) => ({ output: { tool:"logic2board", command, ...output }, exitCode });

export async function runM0Command(command, input = {}, context = {}) {
  if (!M0_COMMANDS.includes(command)) return wrapped(command, { outcome:"unsupported", message:"Unknown M0 command", maturity:"blocked" }, 2);
  try {
    if (command === "doctor") {
      const explicit = input.kicadCli ?? context.kicadCli;
      const candidates = explicit ? [explicit] : executableCandidates();
      const result = await discoverKiCad({ candidates });
      return wrapped(command, { selected:result.selected, attempts:result.attempts, diagnostics:result.diagnostics ?? [] }, result.selected ? 0 : 2);
    }
    if (command === "compatibility") {
      const explicit = input.kicadCli ?? context.kicadCli;
      const discovered = await discoverKiCad(explicit ? { candidates:[explicit] } : {});
      return wrapped(command, compatibilityReport(discovered.selected), 0);
    }
    if (["inspect", "maturity", "validate"].includes(command)) {
      const path = context.allowedRoots
        ? await canonicalInput(input.path, await canonicalRoots(context.allowedRoots))
        : input.path;
      const result = await runReadCommand(command, path);
      return { output:result.output, exitCode:result.exitCode };
    }
    let result;
    if (command === "preview") result = await previewMutation(input, context);
    else if (command === "apply") {
      const discovered = await discoverKiCad(context.kicadCli ? { candidates:[context.kicadCli] } : {});
      const selected = discovered.selected;
      const nativeValidate = selected?.capabilities.pcb_drc
        ? stage => validateStagedPcbWithKiCad({ executable:selected.executable, version:selected.version.normalized, source:stage })
        : undefined;
      result = await applyMutation(input.planId, { ...context, nativeValidate });
    } else if (command === "rollback") result = await rollbackMutation(input.transactionId, context);
    else {
      try { result = await emitTransactionEvidence(input.transactionId, context); }
      catch (error) { result = { outcome:"fail", message:error.message, maturity:"blocked" }; }
    }
    return wrapped(command, result, result.outcome === "pass" ? 0 : 2);
  } catch (error) {
    return wrapped(command, { outcome:"fail", message:error.message, maturity:"blocked" }, 2);
  }
}
