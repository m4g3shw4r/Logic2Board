import { MODEL_PROVIDER_CONTRACT_VERSION } from "./contract.mjs";

const words = value => String(value).trim().split(/\s+/).filter(Boolean);

// A deterministic offline parser used by tests and local demonstrations. It is
// intentionally not an engineering model and never sees project contents.
export function createMockProvider({ responses = null, throwOn = null, delayMs = 0 } = {}) {
  let index = 0;
  return Object.freeze({
    contractVersion: MODEL_PROVIDER_CONTRACT_VERSION,
    identity: "deterministic-local-mock-v1",
    async propose({ input }) {
      if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs));
      if (throwOn?.test?.(input)) throw new Error("Mock provider exception");
      if (responses) return structuredClone(responses[index++] ?? { type:"intent", intent:"help" });
      const [headRaw, ...rest] = words(input), head=headRaw?.toLowerCase();
      if (["doctor", "compatibility"].includes(head)) return { type:"tool_proposal", tool:head, arguments:{} };
      if (["inspect", "maturity", "validate"].includes(head)) return { type:"tool_proposal", tool:head, arguments:{ path:rest[0] ?? "." } };
      if (head === "preview") return { type:"tool_proposal", tool:"preview", arguments:{ source:rest[0], reference:rest[1], position:{x:Number(rest[2]),y:Number(rest[3])} } };
      if (["apply", "rollback", "evidence", "confirm", "route", "shell", "exec", "manufacture"].includes(head)) return { type:"intent", intent:"unsupported", message:"This request is unavailable to the model. Trusted slash controls are parsed only from the local human terminal." };
      return { type:"intent", intent:"help" };
    }
  });
}
