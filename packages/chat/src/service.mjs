import { lstat, readFile, rename, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { dirname, relative, resolve } from "node:path";
import { canonicalRoots, sessionPaths } from "../../transactions/src/path-policy.mjs";
import { runM0Command } from "../../core/src/command-service.mjs";
import { assertProvider } from "../../model-providers/src/contract.mjs";

export const CHAT_CONTRACT_VERSION = "l2b-chat-session-v1";
export const CHAT_TOOLS = Object.freeze(["doctor","compatibility","inspect","maturity","validate","preview"]);
export const MAX_CHAT_ITERATIONS = 3;
const hash = value => createHash("sha256").update(value).digest("hex");
const unsupported = message => ({ kind:"limitation", result:{ outcome:"unsupported", maturity:"blocked", message } });
const inside = (root, target) => { const rel=relative(root,target); return rel==="" || (!rel.startsWith("..\\") && rel!==".." && !rel.startsWith("../")); };

function proposalError(message) { return { kind:"refusal", result:{outcome:"review_required",maturity:"blocked",message} }; }
const secretLike = /(?:sk-[A-Za-z0-9_-]{12,}|OPENAI_API_KEY\s*[=:]\s*\S+)/i;
const absolutePath = /(?:[A-Za-z]:[\\/]|\/(?:home|Users)\/)/;
function providerSafe(value, root) {
  const encoded=JSON.stringify(value,(_,item)=>typeof item === "string" ? item.replaceAll(root,".") : item);
  return encoded.length > 24_000 ? {outcome:"error",message:"Bounded local result omitted."} : JSON.parse(encoded);
}
function normalizeProposal(raw, root) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return proposalError("Malformed provider response was refused.");
  if (raw.type !== "tool_proposal") return raw.type === "intent" ? {kind:"conversation", text:raw.message ?? "Ask for doctor, compatibility, inspect, maturity, validate, or preview."} : proposalError("Malformed provider response was refused.");
  if (!CHAT_TOOLS.includes(raw.tool)) return unsupported("Requested capability is not available in M1 chat; use the normal non-chat CLI/MCP authority path.");
  const args = raw.arguments;
  if (!args || typeof args !== "object" || Array.isArray(args)) return proposalError("Tool proposal arguments must be an object.");
  const exact = (keys) => Object.keys(args).every(k=>keys.includes(k));
  if (["doctor","compatibility"].includes(raw.tool) && exact([])) return {kind:"proposal",tool:raw.tool,arguments:{}};
  if (["inspect","maturity","validate"].includes(raw.tool) && exact(["path"]) && typeof args.path === "string" && args.path.length) {
    if (resolve(root,args.path) !== root && !inside(root,resolve(root,args.path))) return proposalError("Requested path escapes the frozen authorized project root.");
    return {kind:"proposal",tool:raw.tool,arguments:{path:resolve(root,args.path)}};
  }
  if (raw.tool === "preview" && exact(["source","reference","position"]) && typeof args.source === "string" && typeof args.reference === "string" && args.reference && args.position && Number.isFinite(args.position.x) && Number.isFinite(args.position.y)) {
    if (!inside(root,resolve(root,args.source))) return proposalError("Requested path escapes the frozen authorized project root.");
    return {kind:"proposal",tool:"preview",arguments:{operation:"move_footprint",source:resolve(root,args.source),reference:args.reference,position:{x:args.position.x,y:args.position.y}}};
  }
  return proposalError("Schema-invalid provider proposal was refused.");
}

function citations(output, root, tool, args) {
  const sources = output?.result?.design?.sources ?? output?.plan?.sources ?? [];
  if (sources.length) return sources.map(source => ({ tool, sourcePath:relative(root,source.id ?? source.path), sourceHash:source.sha256 ?? null, adapter:source.adapter ?? output?.plan?.adapter?.id ?? null, freshness:"current_tool_result" }));
  // Maturity/validate deliberately return compact reports, so retain their
  // actual bounded input as an explicit citation without inventing a hash.
  return args.path || args.source ? [{ tool, sourcePath:relative(root,args.path ?? args.source), sourceHash:null, adapter:null, freshness:"current_tool_result" }] : [];
}

async function sessionFile(root, id) {
  const base=await sessionPaths(root);
  return resolve(base,id+".jsonl");
}
async function appendRecord(file, record, { write = writeFile, move = rename } = {}) {
  const line=JSON.stringify(record)+"\n", tmp=file+"."+randomUUID()+".tmp";
  // Atomic replacement of a complete append snapshot prevents partial JSON records.
  let current=""; try { current=await readFile(file,"utf8"); } catch (error) { if(error.code!=="ENOENT") throw error; }
  await write(tmp,current+line,{encoding:"utf8",flag:"wx"}); await move(tmp,file);
}

export async function createChatSession({ root, provider, clock = () => new Date().toISOString(), id = randomUUID(), persistence = {} }) {
  const [authorizedRoot] = await canonicalRoots([root]);
  assertProvider(provider);
  const file=await sessionFile(authorizedRoot,id), rootIdentity=hash(authorizedRoot);
  const base={contractVersion:CHAT_CONTRACT_VERSION,sessionId:id,authorizedRootIdentity:rootIdentity,createdAt:clock(),updatedAt:clock(),providerId:provider.providerId ?? provider.identity ?? "unknown",modelId:provider.model ?? null};
  await appendRecord(file,{type:"session_start",...base},persistence);
  return Object.freeze({ id, root:authorizedRoot, file, provider, rootIdentity, clock, persistence });
}

export async function chatTurn(session, input, { timeoutMs = 1000 } = {}) {
  if (typeof input !== "string" || !input.trim()) return proposalError("Enter a request or type help.");
  if (secretLike.test(input)) return proposalError("Credentials are not accepted in chat input.");
  if (session.provider.providerId === "openai" && absolutePath.test(input)) return proposalError("Absolute local paths are not sent to remote providers; use a project-relative path.");
  let raw, reply, toolResult=null, finalText=null, proposal=null, used=new Set(), iterations=0;
  while (iterations++ < MAX_CHAT_ITERATIONS) {
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),timeoutMs);
    try { raw=await Promise.race([session.provider.propose({input,toolResult:toolResult && providerSafe(toolResult,session.root),signal:controller.signal}),new Promise((_,reject)=>setTimeout(()=>reject(new Error("timeout")),timeoutMs))]); }
    catch { raw={type:"provider_error",code:"timeout",message:"Provider timed out."}; } finally { clearTimeout(timer); }
    if (raw?.type === "provider_error") { reply={kind:"limitation",result:{outcome:"error",maturity:"blocked",message:raw.message,providerCode:raw.code}}; break; }
    const normalized=normalizeProposal(raw,session.root);
    if (normalized.kind !== "proposal") { reply=normalized; finalText=normalized.text ?? null; break; }
    const fingerprint=normalized.tool+JSON.stringify(normalized.arguments);
    if (used.has(fingerprint)) { reply=proposalError("Duplicate tool proposal was refused."); break; }
    used.add(fingerprint); proposal=normalized;
    const executed=await runM0Command(normalized.tool,normalized.arguments,{allowedRoots:[session.root]});
    normalized.result=executed.output; normalized.citations=citations(executed.output,session.root,normalized.tool,normalized.arguments);
    toolResult={tool:normalized.tool,status:executed.output?.outcome ?? executed.output?.result?.status ?? "unknown",result:providerSafe(executed.output,session.root)};
    // Mock stays one-shot and deterministic; real providers may continue once.
    if (session.provider.providerId !== "openai") { reply=normalized; break; }
    if (iterations === MAX_CHAT_ITERATIONS) { reply={...normalized,kind:"proposal",finalText:"Tool iteration limit reached; authoritative result shown."}; break; }
  }
  reply ??= proposalError("Tool iteration limit reached; no further action was taken.");
  if (proposal && reply.kind === "conversation") { reply.proposal=proposal; reply.result=proposal.result; reply.citations=proposal.citations; }
  const record={type:"turn",contractVersion:CHAT_CONTRACT_VERSION,sessionId:session.id,authorizedRootIdentity:session.rootIdentity,at:session.clock(),input:secretLike.test(input)?"[redacted]":input,providerId:session.provider.providerId ?? session.provider.identity ?? "unknown",modelId:session.provider.model ?? null,turnStatus:reply.result?.outcome ?? reply.kind,validatedProposal:proposal ? {tool:proposal.tool,arguments:proposal.arguments} : null,localResult:proposal?.result ?? reply.result ?? null,citations:proposal?.citations ?? reply.citations ?? [],usage:raw?.usage ?? null};
  try { await appendRecord(session.file,record,session.persistence); } catch (error) { return {kind:"limitation",result:{outcome:"error",maturity:"blocked",message:"Session persistence failed; no project source was changed."}}; }
  return reply;
}

export async function verifySession(file, root) {
  const [authorizedRoot]=await canonicalRoots([root]); const info=await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || !inside(resolve(authorizedRoot,".l2b","sessions"),resolve(file))) throw new Error("Session record is outside authorized runtime storage");
  const lines=(await readFile(file,"utf8")).trim().split("\n").filter(Boolean).map(line=>JSON.parse(line));
  if (!lines.length || lines.some(r=>r.contractVersion !== CHAT_CONTRACT_VERSION || r.authorizedRootIdentity !== hash(authorizedRoot))) throw new Error("Session record is malformed, tampered, stale, or belongs to another project");
  return lines;
}
