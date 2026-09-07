/** Optional engines are advisory-only and cannot change the core transaction outcome. */
export function validateExternalEngineDescriptor(descriptor) {
  if (!descriptor || typeof descriptor.id !== "string" || !descriptor.id || typeof descriptor.version !== "string" || !descriptor.version || typeof descriptor.license !== "string" || !descriptor.license || descriptor.inputReadiness !== "controlled") throw new Error("Optional engine requires id, version, license, and controlled input readiness");
  return Object.freeze({ id:descriptor.id, version:descriptor.version, license:descriptor.license, inputReadiness:"controlled", mode:"optional-advisory" });
}

export async function runOptionalExternalEngine(descriptor, { runner } = {}) {
  const engine = validateExternalEngineDescriptor(descriptor);
  if (!runner) return { outcome:"not_available", engine, isolated:true, message:"Optional engine is not installed or configured; core workflow continues." };
  try {
    const result = await runner(engine);
    return { outcome:result?.outcome === "pass" ? "pass" : "fail", engine, isolated:true, result:result ?? null };
  } catch (error) {
    return { outcome:"fail", engine, isolated:true, message:error.message };
  }
}
