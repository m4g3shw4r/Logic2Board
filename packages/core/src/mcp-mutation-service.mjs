// Backwards-compatible transport-neutral mutation seam. The complete M0
// transport uses runM0Command from command-service.mjs.
import { runM0Command } from "./command-service.mjs";
export async function runMutationTool(name, input, context) {
  const result = await runM0Command(name, input, context);
  if (result.output?.tool !== "logic2board") return result.output;
  const { tool, command, ...output } = result.output;
  return output;
}
