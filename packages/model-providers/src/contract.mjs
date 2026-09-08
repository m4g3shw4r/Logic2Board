// Provider modules are deliberately pure: they receive conversation text only,
// return JSON-like data only, and have no filesystem, process, or network API.
export const MODEL_PROVIDER_CONTRACT_VERSION = "l2b-model-provider-v1";

// This is intentionally product-neutral.  Providers return either a small
// conversational message or one local function proposal; they never execute it.
export const PROVIDER_TOOLS = Object.freeze(["doctor","compatibility","inspect","maturity","validate","preview"]);

export function assertProvider(provider) {
  if (!provider || provider.contractVersion !== MODEL_PROVIDER_CONTRACT_VERSION || typeof provider.propose !== "function") {
    throw new TypeError("Provider must implement the versioned l2b-model-provider-v1 propose contract");
  }
  return provider;
}
