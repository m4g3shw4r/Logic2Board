import { lstat, readFile, rename, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { isAbsolute, relative, resolve } from "node:path";
import { canonicalRoots, sessionPaths } from "../../transactions/src/path-policy.mjs";
import { describeTransaction } from "../../transactions/src/service.mjs";
import { runM0Command } from "../../core/src/command-service.mjs";
import { assertProvider } from "../../model-providers/src/contract.mjs";

export const CHAT_CONTRACT_VERSION = "l2b-chat-session-v1";
export const AUTHORIZATION_CONTRACT_VERSION = "l2b-local-authorization-v1";
export const CHAT_TOOLS = Object.freeze(["doctor","compatibility","inspect","maturity","validate","preview"]);
export const LOCAL_CONTROL_COMMANDS = Object.freeze(["/pending","/apply <exact-plan-id>","/evidence <exact-transaction-id>","/rollback <exact-transaction-id>","/confirm rollback <exact-transaction-id>","/cancel","/help"]);
export const MAX_CHAT_ITERATIONS = 3;
export const DEFAULT_AUTHORIZATION_TIMEOUT_MS = 120_000;
const hash = value => createHash("sha256").update(value).digest("hex");
const unsupported = message => ({ kind:"limitation", result:{ outcome:"unsupported", maturity:"blocked", message } });
const refusal = message => ({ kind:"refusal", result:{outcome:"review_required",maturity:"blocked",message} });
const inside = (root, target) => { const rel=relative(root,target); return rel==="" || (!rel.startsWith("..\\") && rel!==".." && !rel.startsWith("../")); };
const secretLike = /(?:sk-[A-Za-z0-9_-]{12,}|OPENAI_API_KEY\s*[=:]\s*\S+)/i;
const absolutePathText = /(?:[A-Za-z]:[\\/]|\/(?:home|Users|tmp|var|opt|etc)\/)/;
const privilegedIdentifier = /(?:l2b1\.[A-Za-z0-9_-]+\.[a-f0-9]{64}|\b[a-f0-9]{64}\b)/;
const privilegedIdentifierGlobal = /(?:l2b1\.[A-Za-z0-9_-]+\.[a-f0-9]{64}|\b[a-f0-9]{64}\b)/g;
const naturalAuthorization = /^(?:apply it|yes|continue|i approve|approved|confirm|do it)[.!]?$/i;
const controlBytes = /[\u0000-\u001f\u007f-\u009f]/;
const ansi = /[\u001b\u009b](?:\[[0-?]*[ -\/]*[@-~]|\][^\u0007]*(?:\u0007|\u001b\\)|[@-_])/g;
const slashLookalike = /[\u002f\u2044\u2215\uff0f]/;

export function sanitizeUntrustedTerminalText(value) {
  return String(value ?? "").replace(ansi, "").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, "�");
}

function proposalError(message) { return refusal(message); }
function providerSafe(value, root) {
  const sensitiveKeys=new Set(["planId","transactionId","backup","location","allowedRoots","authorization","confirmationToken","recoveryReference"]);
  const scrub=(item,key="") => {
    if (sensitiveKeys.has(key)) return "[local-identifier-redacted]";
    if (Array.isArray(item)) return item.map(entry=>scrub(entry));
    if (item && typeof item === "object") return Object.fromEntries(Object.entries(item).map(([name,entry])=>[name,scrub(entry,name)]));
    if (typeof item !== "string") return item;
    let text=item.replaceAll(root,".");
    if (privilegedIdentifier.test(text)) text=text.replace(privilegedIdentifierGlobal,"[local-identifier-redacted]");
    if (isAbsolute(text) || absolutePathText.test(text)) return "[local-path-redacted]";
    return sanitizeUntrustedTerminalText(text);
  };
  const safe=scrub(value), encoded=JSON.stringify(safe);
  return encoded.length > 24_000 ? {outcome:"error",message:"Bounded local result omitted."} : safe;
}

function normalizeProposal(raw, root) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return proposalError("Malformed provider response was refused.");
  if (raw.type !== "tool_proposal") return raw.type === "intent" ? {kind:"conversation", text:sanitizeUntrustedTerminalText(raw.message ?? "Ask for doctor, compatibility, inspect, maturity, validate, or preview.")} : proposalError("Malformed provider response was refused.");
  if (!CHAT_TOOLS.includes(raw.tool)) return unsupported("Requested capability is not available to the model. Privileged local controls are terminal-only.");
  const args = raw.arguments;
  if (!args || typeof args !== "object" || Array.isArray(args)) return proposalError("Tool proposal arguments must be an object.");
  if ([raw.tool,...Object.values(args).flatMap(value=>typeof value === "string" ? [value] : [])].some(value=>controlBytes.test(value))) return proposalError("Control or multiline bytes in a provider proposal were refused.");
  const exact = keys => Object.keys(args).every(key=>keys.includes(key));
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
  return args.path || args.source ? [{ tool, sourcePath:relative(root,args.path ?? args.source), sourceHash:null, adapter:null, freshness:"current_tool_result" }] : [];
}

async function sessionFiles(root, id) {
  const base=await sessionPaths(root);
  return { conversation:resolve(base,id+".jsonl"), authorization:resolve(base,id+".authorizations.jsonl") };
}
async function appendRecord(file, record, { write = writeFile, move = rename } = {}) {
  const line=JSON.stringify(record)+"\n", tmp=file+"."+randomUUID()+".tmp";
  let current=""; try { current=await readFile(file,"utf8"); } catch (error) { if(error.code!=="ENOENT") throw error; }
  await write(tmp,current+line,{encoding:"utf8",flag:"wx"}); await move(tmp,file);
}
const providerIdentity = provider => ({ providerId:provider.providerId ?? provider.identity ?? "unknown", modelId:provider.model ?? null });
const rootIdentityFor = async root => { const info=await lstat(root); return hash(`${root}\0${info.dev}\0${info.ino}`); };
const timeValue = session => { const parsed=Date.parse(session.clock()); return Number.isFinite(parsed) ? parsed : Date.now(); };
const identifierChecksum = identifier => identifier.startsWith("l2b1.") ? identifier.split(".").at(-1) : hash(identifier);

async function authorizationEvent(session, { operation, identifier=null, decision, result=decision, sourcePath=null, beforeHash=null, afterHash=null, evidenceReferences=[] }) {
  const record={type:"authorization",contractVersion:AUTHORIZATION_CONTRACT_VERSION,eventId:randomUUID(),at:session.clock(),sessionId:session.id,authorizedRootIdentity:session.rootIdentity,operation,subjectChecksum:identifier ? identifierChecksum(identifier) : null,decision,result,sourcePath:sourcePath ? relative(session.root,resolve(session.root,sourcePath)) : null,beforeHash,afterHash,evidenceReferences};
  await appendRecord(session.authorizationFile,record,session.persistence);
  return record;
}

async function boundaryState(session) {
  const currentProvider=providerIdentity(session.provider), frozen=session.control;
  if (session.id !== frozen.sessionId || session.rootIdentity !== frozen.rootIdentity) return "session_or_root_changed";
  if (session.provider !== frozen.providerRef || currentProvider.providerId !== frozen.providerId || currentProvider.modelId !== frozen.modelId) return "provider_changed";
  try { const [root]=await canonicalRoots([session.root]); if (root !== session.root || await rootIdentityFor(root) !== frozen.rootIdentity) return "root_changed"; }
  catch { return "root_unavailable"; }
  return null;
}

function planSummary(session, output) {
  const plan=output.plan, change=plan.semanticChanges[0], source=plan.sources[0];
  return {operation:plan.operation,exactTarget:{reference:change.reference},sourcePath:relative(session.root,source.path),beforeHash:source.sha256,semanticChange:change,adapter:{id:plan.adapter.id,maturity:output.maturity ?? plan.adapter.status},unsupportedOrUncertainData:{count:plan.unsupportedData.length,kinds:plan.unsupportedData.slice(0,10).map(item=>item.token ?? "unknown")},requiredValidation:plan.requiredValidation,applyEligibility:output.eligibleToApply === true,planIdChecksum:identifierChecksum(output.planId),exactPlanId:output.planId,sourceModified:false,notice:"Preview has not modified the source. Apply only with /apply followed by this exact immutable plan ID."};
}

async function expirePending(session) {
  const now=timeValue(session);
  for (const [id,pending] of session.control.pendingPlans) if (now > pending.expiresAt) {
    session.control.pendingPlans.delete(id); session.control.usedPlans.add(id);
    await authorizationEvent(session,{operation:"apply",identifier:id,decision:"expired",result:"expired",sourcePath:pending.summary.sourcePath,beforeHash:pending.summary.beforeHash});
  }
  const rollback=session.control.pendingRollback;
  if (rollback && now > rollback.expiresAt) {
    session.control.pendingRollback=null;
    await authorizationEvent(session,{operation:"rollback",identifier:rollback.transactionId,decision:"expired",result:"expired",sourcePath:rollback.summary.sourcePath,beforeHash:rollback.summary.beforeHash,afterHash:rollback.summary.afterHash});
  }
}

async function registerPreview(session, reply) {
  const output=reply.kind === "proposal" ? reply.result : reply.proposal?.tool === "preview" ? reply.result : null;
  if (output?.command !== "preview" || output.outcome !== "pass" || !output.eligibleToApply || !output.planId) return null;
  const summary=planSummary(session,output);
  session.control.pendingPlans.set(output.planId,{summary,expiresAt:timeValue(session)+session.control.authorizationTimeoutMs});
  return summary;
}

export async function createChatSession({ root, provider, clock = () => new Date().toISOString(), id = randomUUID(), persistence = {}, authorizationTimeoutMs = DEFAULT_AUTHORIZATION_TIMEOUT_MS }) {
  const [authorizedRoot] = await canonicalRoots([root]); assertProvider(provider);
  if (!Number.isFinite(authorizationTimeoutMs) || authorizationTimeoutMs <= 0) throw new TypeError("Authorization timeout must be a positive finite duration");
  const files=await sessionFiles(authorizedRoot,id), rootIdentity=await rootIdentityFor(authorizedRoot), identity=providerIdentity(provider);
  const base={contractVersion:CHAT_CONTRACT_VERSION,sessionId:id,authorizedRootIdentity:rootIdentity,createdAt:clock(),updatedAt:clock(),...identity};
  await appendRecord(files.conversation,{type:"session_start",...base},persistence);
  const control={sessionId:id,rootIdentity,...identity,providerRef:provider,authorizationTimeoutMs,pendingPlans:new Map(),pendingRollback:null,usedPlans:new Set()};
  return Object.freeze({id,root:authorizedRoot,file:files.conversation,authorizationFile:files.authorization,provider,rootIdentity,clock,persistence,control});
}

export async function chatTurn(session, input, { timeoutMs = 1000 } = {}) {
  if (typeof input !== "string" || !input.trim()) return proposalError("Enter a request or type help.");
  if (secretLike.test(input)) return proposalError("Credentials are not accepted in chat input.");
  if (controlBytes.test(input) || input.trimStart().startsWith("/") || privilegedIdentifier.test(input) || naturalAuthorization.test(input.trim())) return proposalError("Privileged commands, identifiers, and authorization decisions are accepted only by the trusted local control channel.");
  if (session.provider.providerId === "openai" && absolutePathText.test(input)) return proposalError("Absolute local paths are not sent to remote providers; use a project-relative path.");
  let raw, reply, toolResult=null, proposal=null, used=new Set(), iterations=0;
  while (iterations++ < MAX_CHAT_ITERATIONS) {
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),timeoutMs);
    try { raw=await Promise.race([session.provider.propose({input,toolResult:toolResult && providerSafe(toolResult,session.root),signal:controller.signal}),new Promise((_,reject)=>setTimeout(()=>reject(new Error("timeout")),timeoutMs))]); }
    catch { raw={type:"provider_error",code:"timeout",message:"Provider timed out."}; } finally { clearTimeout(timer); }
    if (raw?.type === "provider_error") { reply={kind:"limitation",result:{outcome:"error",maturity:"blocked",message:raw.message,providerCode:raw.code}}; break; }
    const normalized=normalizeProposal(raw,session.root);
    if (normalized.kind !== "proposal") { reply=normalized; break; }
    const fingerprint=normalized.tool+JSON.stringify(normalized.arguments);
    if (used.has(fingerprint)) { reply=proposalError("Duplicate tool proposal was refused."); break; }
    used.add(fingerprint); proposal=normalized;
    const executed=await runM0Command(normalized.tool,normalized.arguments,{allowedRoots:[session.root]});
    normalized.result=executed.output; normalized.citations=citations(executed.output,session.root,normalized.tool,normalized.arguments);
    toolResult={tool:normalized.tool,status:executed.output?.outcome ?? executed.output?.result?.status ?? "unknown",result:providerSafe(executed.output,session.root)};
    if (session.provider.providerId !== "openai") { reply=normalized; break; }
    if (iterations === MAX_CHAT_ITERATIONS) { reply={...normalized,kind:"proposal",finalText:"Tool iteration limit reached; authoritative result shown."}; break; }
  }
  reply ??= proposalError("Tool iteration limit reached; no further action was taken.");
  if (proposal && reply.kind === "conversation") { reply.proposal=proposal; reply.result=proposal.result; reply.citations=proposal.citations; }
  const record={type:"turn",contractVersion:CHAT_CONTRACT_VERSION,sessionId:session.id,authorizedRootIdentity:session.rootIdentity,at:session.clock(),input:secretLike.test(input)?"[redacted]":sanitizeUntrustedTerminalText(input),...providerIdentity(session.provider),turnStatus:reply.result?.outcome ?? reply.kind,validatedProposal:proposal ? {tool:proposal.tool,arguments:providerSafe(proposal.arguments,session.root)} : null,localResult:providerSafe(proposal?.result ?? reply.result ?? null,session.root),citations:proposal?.citations ?? reply.citations ?? [],usage:raw?.usage ?? null};
  try { await appendRecord(session.file,record,session.persistence); } catch { return {kind:"limitation",result:{outcome:"error",maturity:"blocked",message:"Session persistence failed; no project source was changed."}}; }
  return reply;
}

async function rejectControl(session, operation, identifier, message) {
  await authorizationEvent(session,{operation,identifier,decision:"rejected",result:"rejected"}).catch(()=>{});
  return {kind:"control",trusted:true,operation,status:"rejected",message};
}

export async function cancelPendingAuthorizations(session, reason="cancelled") {
  const plans=[...session.control.pendingPlans]; const rollback=session.control.pendingRollback;
  session.control.pendingPlans.clear(); session.control.pendingRollback=null;
  for (const [id,value] of plans) { session.control.usedPlans.add(id); await authorizationEvent(session,{operation:"apply",identifier:id,decision:"cancelled",result:reason,sourcePath:value.summary.sourcePath,beforeHash:value.summary.beforeHash}).catch(()=>{}); }
  if (rollback) await authorizationEvent(session,{operation:"rollback",identifier:rollback.transactionId,decision:"cancelled",result:reason,sourcePath:rollback.summary.sourcePath,beforeHash:rollback.summary.beforeHash,afterHash:rollback.summary.afterHash}).catch(()=>{});
  return {kind:"control",trusted:true,operation:"cancel",status:"cancelled",message:plans.length || rollback ? "Pending local authorization cancelled." : "No pending local authorization remained."};
}

export async function handleLocalHumanInput(session, input, { trusted = true, timeoutMs = 1000 } = {}) {
  if (typeof input !== "string") return proposalError("Local input must be one text line.");
  const trimmed=input.trim();
  // Slash lookalikes are not conversation: treating them as provider input
  // would make malformed local-control attempts a remote data path.
  if (slashLookalike.test(trimmed) && !trimmed.startsWith("/")) {
    await cancelPendingAuthorizations(session,"malformed_input");
    return rejectControl(session,"control",null,"Malformed local control syntax was rejected; pending authorization was cancelled.");
  }
  if (!trimmed.startsWith("/")) {
    if (controlBytes.test(input) || naturalAuthorization.test(trimmed) || privilegedIdentifier.test(input)) {
      await cancelPendingAuthorizations(session,"malformed_or_untrusted_authorization");
      return rejectControl(session,"authorization",null,"Natural-language approval, multiline/control input, and privileged identifiers are not authorization. Use an exact trusted slash command shown by /help.");
    }
    const reply=await chatTurn(session,input,{timeoutMs}); const summary=await registerPreview(session,reply);
    return summary ? {...reply,approvalSummary:summary} : reply;
  }
  if (!trusted) { await cancelPendingAuthorizations(session,"untrusted_input_channel"); return {kind:"control",trusted:true,operation:"control",status:"rejected",message:"Privileged controls are interactive-only; --input, piped stdin, and JSON mode never authorize them."}; }
  if (controlBytes.test(input) || input !== trimmed || /\s{2,}/.test(input)) { await cancelPendingAuthorizations(session,"malformed_input"); return {kind:"control",trusted:true,operation:"control",status:"rejected",message:"Malformed, multiline, pasted, or control-sequence input was rejected; pending authorization was cancelled."}; }
  await expirePending(session);
  const boundary=await boundaryState(session);
  if (boundary) { await cancelPendingAuthorizations(session,boundary); return {kind:"control",trusted:true,operation:"control",status:"rejected",message:"Session, root, or provider identity changed; pending authorization was cancelled."}; }
  const parts=trimmed.split(" "), command=parts[0];
  if (command === "/help" && parts.length === 1) return {kind:"control",trusted:true,operation:"help",status:"pass",commands:LOCAL_CONTROL_COMMANDS};
  if (command === "/pending" && parts.length === 1) return {kind:"control",trusted:true,operation:"pending",status:"pass",plans:[...session.control.pendingPlans.values()].map(value=>value.summary),rollback:session.control.pendingRollback?.summary ?? null};
  if (command === "/cancel" && parts.length === 1) return cancelPendingAuthorizations(session,"cancelled");
  if (command === "/apply") {
    if (parts.length !== 2) { await cancelPendingAuthorizations(session,"malformed_input"); return rejectControl(session,"apply",parts[1] ?? null,"Use /apply <exact-plan-id>; aliases, prefixes, truncation, and implicit selection are refused."); }
    const id=parts[1], pending=session.control.pendingPlans.get(id);
    await authorizationEvent(session,{operation:"apply",identifier:id,decision:"requested",result:"requested",sourcePath:pending?.summary.sourcePath ?? null,beforeHash:pending?.summary.beforeHash ?? null});
    if (!pending) { await cancelPendingAuthorizations(session,"identifier_mismatch"); return rejectControl(session,"apply",id,session.control.usedPlans.has(id) ? "Plan authorization is expired, cancelled, or already consumed; replay was rejected." : "No exact pending plan in this session matches that ID."); }
    session.control.pendingPlans.delete(id); session.control.usedPlans.add(id);
    await authorizationEvent(session,{operation:"apply",identifier:id,decision:"confirmed",result:"confirmed",sourcePath:pending.summary.sourcePath,beforeHash:pending.summary.beforeHash});
    const executed=await runM0Command("apply",{planId:id},{allowedRoots:[session.root]}), transaction=executed.output.transaction;
    await authorizationEvent(session,{operation:"apply",identifier:id,decision:executed.output.outcome === "pass" ? "applied" : "failed",result:executed.output.outcome,sourcePath:pending.summary.sourcePath,beforeHash:transaction?.beforeHash ?? pending.summary.beforeHash,afterHash:transaction?.afterHash ?? null});
    return transaction ? {kind:"control",trusted:true,operation:"apply",status:"applied",transaction:{transactionId:transaction.transactionId,sourcePath:pending.summary.sourcePath,beforeHash:transaction.beforeHash,afterHash:transaction.afterHash,validation:transaction.validation,maturity:executed.output.maturity}} : {kind:"control",trusted:true,operation:"apply",status:"failed",message:executed.output.message,maturity:executed.output.maturity};
  }
  if (command === "/evidence") {
    if (parts.length !== 2 || !/^[a-f0-9]{64}$/.test(parts[1])) { await cancelPendingAuthorizations(session,"malformed_input"); return rejectControl(session,"evidence",parts[1] ?? null,"Use /evidence <exact-transaction-id>; prefixes and altered IDs are refused."); }
    const id=parts[1]; let transactionSummary=null; try { transactionSummary=await describeTransaction(id,{allowedRoots:[session.root]}); } catch {}
    await authorizationEvent(session,{operation:"evidence",identifier:id,decision:"requested",result:"requested",sourcePath:transactionSummary?.sourcePath ?? null,beforeHash:transactionSummary?.beforeHash ?? null,afterHash:transactionSummary?.afterHash ?? null});
    await authorizationEvent(session,{operation:"evidence",identifier:id,decision:"confirmed",result:"confirmed",sourcePath:transactionSummary?.sourcePath ?? null,beforeHash:transactionSummary?.beforeHash ?? null,afterHash:transactionSummary?.afterHash ?? null});
    const executed=await runM0Command("evidence",{transactionId:id},{allowedRoots:[session.root]});
    if (executed.output.outcome !== "pass") { await authorizationEvent(session,{operation:"evidence",identifier:id,decision:"failed",result:executed.output.outcome}); return {kind:"control",trusted:true,operation:"evidence",status:"failed",message:executed.output.message}; }
    const manifest=executed.output.manifest;
    await authorizationEvent(session,{operation:"evidence",identifier:id,decision:"evidence_emitted",result:"evidence_emitted",beforeHash:manifest.sources[0].sha256,afterHash:manifest.outputs[0].sha256,evidenceReferences:[manifest.manifestHash]});
    return {kind:"control",trusted:true,operation:"evidence",status:"pass",transactionId:id,manifestHash:manifest.manifestHash,integrity:"valid",freshness:executed.output.freshness,readiness:manifest.readiness,findings:manifest.findings,validation:manifest.validation,limitations:manifest.limitations};
  }
  if (command === "/rollback") {
    if (parts.length !== 2 || !/^[a-f0-9]{64}$/.test(parts[1])) { await cancelPendingAuthorizations(session,"malformed_input"); return rejectControl(session,"rollback",parts[1] ?? null,"Use /rollback <exact-transaction-id>; prefixes and altered IDs are refused."); }
    const id=parts[1]; if (session.control.pendingRollback) await cancelPendingAuthorizations(session,"superseded");
    let summary; try { summary=await describeTransaction(id,{allowedRoots:[session.root]}); } catch(error) { await authorizationEvent(session,{operation:"rollback",identifier:id,decision:"requested",result:"requested"}); return rejectControl(session,"rollback",id,error.message); }
    await authorizationEvent(session,{operation:"rollback",identifier:id,decision:"requested",result:"requested",sourcePath:summary.sourcePath,beforeHash:summary.beforeHash,afterHash:summary.afterHash});
    if (!summary.rollbackEligible) return rejectControl(session,"rollback",id,summary.currentState === "already_rolled_back" ? "Rollback rejected: transaction is already rolled back." : "Rollback rejected: current source or recovery data does not match the transaction.");
    session.control.pendingRollback={transactionId:id,summary,expiresAt:timeValue(session)+session.control.authorizationTimeoutMs};
    return {kind:"control",trusted:true,operation:"rollback",status:"confirmation_required",summary:{...summary,notice:"No source has changed. Confirm separately with /confirm rollback followed by this exact transaction ID."}};
  }
  if (command === "/confirm") {
    if (parts.length !== 3 || parts[1] !== "rollback" || !/^[a-f0-9]{64}$/.test(parts[2])) { await cancelPendingAuthorizations(session,"malformed_input"); return rejectControl(session,"rollback",parts[2] ?? null,"Use /confirm rollback <exact-transaction-id>."); }
    const id=parts[2], pending=session.control.pendingRollback;
    if (!pending || pending.transactionId !== id) return rejectControl(session,"rollback",id,"No exact pending rollback in this session matches that transaction ID.");
    session.control.pendingRollback=null;
    let current; try { current=await describeTransaction(id,{allowedRoots:[session.root]}); } catch(error) { return rejectControl(session,"rollback",id,error.message); }
    if (!current.rollbackEligible || current.currentHash !== pending.summary.currentHash) return rejectControl(session,"rollback",id,"Rollback preconditions changed after the request; authorization was cancelled.");
    await authorizationEvent(session,{operation:"rollback",identifier:id,decision:"confirmed",result:"confirmed",sourcePath:current.sourcePath,beforeHash:current.beforeHash,afterHash:current.afterHash});
    const executed=await runM0Command("rollback",{transactionId:id},{allowedRoots:[session.root]});
    await authorizationEvent(session,{operation:"rollback",identifier:id,decision:executed.output.outcome === "pass" ? "rolled_back" : "failed",result:executed.output.outcome,sourcePath:current.sourcePath,beforeHash:current.beforeHash,afterHash:current.afterHash});
    return executed.output.outcome === "pass" ? {kind:"control",trusted:true,operation:"rollback",status:"rolled_back",transactionId:id,sourcePath:current.sourcePath,restoredHash:executed.output.restoredHash,previousHash:current.afterHash} : {kind:"control",trusted:true,operation:"rollback",status:"failed",message:executed.output.message};
  }
  await cancelPendingAuthorizations(session,"malformed_input");
  return {kind:"control",trusted:true,operation:"control",status:"rejected",message:"Unknown or malformed local control command; pending authorization was cancelled. Use /help."};
}

export async function verifySession(file, root) {
  const [authorizedRoot]=await canonicalRoots([root]); const info=await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || !inside(resolve(authorizedRoot,".l2b","sessions"),resolve(file))) throw new Error("Session record is outside authorized runtime storage");
  const lines=(await readFile(file,"utf8")).trim().split("\n").filter(Boolean).map(line=>JSON.parse(line));
  const expectedRootIdentity=await rootIdentityFor(authorizedRoot);
  if (!lines.length || lines.some(record=>record.contractVersion !== CHAT_CONTRACT_VERSION || record.authorizedRootIdentity !== expectedRootIdentity)) throw new Error("Session record is malformed, tampered, stale, or belongs to another project");
  return lines;
}

export async function verifyAuthorizationRecords(file, root, sessionId) {
  const [authorizedRoot]=await canonicalRoots([root]); const info=await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || !inside(resolve(authorizedRoot,".l2b","sessions"),resolve(file))) throw new Error("Authorization record is outside authorized runtime storage");
  const lines=(await readFile(file,"utf8")).trim().split("\n").filter(Boolean).map(line=>JSON.parse(line));
  const expectedRootIdentity=await rootIdentityFor(authorizedRoot);
  if (!lines.length || lines.some(record=>record.type !== "authorization" || record.contractVersion !== AUTHORIZATION_CONTRACT_VERSION || record.sessionId !== sessionId || record.authorizedRootIdentity !== expectedRootIdentity)) throw new Error("Authorization record is malformed, tampered, stale, or belongs to another session/project");
  return lines;
}
