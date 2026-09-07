// Transport-neutral MCP seam. A server may expose these results directly; it
// receives no filesystem authority beyond the explicit roots provided here.
import { previewMutation, applyMutation, rollbackMutation } from "../../transactions/src/service.mjs";
export async function runMutationTool(name, input, context) {
  if (name === "preview") return previewMutation(input, context);
  if (name === "apply") return applyMutation(input.planId, context);
  if (name === "rollback") return rollbackMutation(input.transactionId, context);
  return { outcome:"unsupported", message:"Unknown mutation tool", maturity:"blocked" };
}
