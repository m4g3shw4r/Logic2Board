#!/usr/bin/env node
import { runM0Command } from "../../../packages/core/src/command-service.mjs";
import { pathToFileURL } from "node:url";
import { cancelPendingAuthorizations, createChatSession, handleLocalHumanInput, sanitizeUntrustedTerminalText } from "../../../packages/chat/src/service.mjs";
import { createMockProvider } from "../../../packages/model-providers/src/mock-provider.mjs";
import { createOpenAIProvider } from "../../../packages/model-providers/src/openai-provider.mjs";

function usage() {
  return ["Usage:","  l2b chat --root <project-root> [--mock] [--json] [--input <request>]","  l2b chat --root <project-root> --provider openai --model <model-id> [--json] [--input <request>]","  l2b doctor [--kicad-cli <path>] [--progress]","  l2b compatibility [--progress]","  l2b inspect <path> [--json] [--progress]","  l2b maturity <path> [--json] [--progress]","  l2b validate <path> [--json] [--progress]","  l2b preview move_footprint --source <pcb> --reference <ref> --x <mm> --y <mm> --root <project-root> [--progress]","  l2b apply <plan-id> --root <project-root> [--progress]","  l2b rollback <transaction-id> --root <project-root> [--progress]","  l2b evidence <transaction-id> --root <project-root> [--progress]"].join("\n");
}

function chatUsage() { return "M1 local chat: doctor, compatibility, inspect [path], maturity [path], validate [path], preview <pcb> <ref> <x> <y>.\nTrusted local controls: /pending; /apply <exact-plan-id>; /evidence <exact-transaction-id>; /rollback <exact-transaction-id>; /confirm rollback <exact-transaction-id>; /cancel; /help. Bare help, status, and exit stay local.\n"; }
const oneLine = value => sanitizeUntrustedTerminalText(JSON.stringify(value));
// The terminal enables bracketed paste itself; the stream adapter treats its
// start/end delimiters as an untrusted paste region even when either delimiter
// is split across arbitrary stream chunks.  Unbracketed byte streams cannot
// distinguish a paste from separately typed lines, so callers must not claim
// that chunking alone authenticates a human command.
export async function* localInputLines(input) {
  let buffered="", line="", inPaste=false;
  const start="\u001b[200~", end="\u001b[201~";
  const emitLines=async function* (text, ambiguous=false) {
    const breaks=[...text.matchAll(/\r\n|\r|\n/g)]; let offset=0;
    for (const match of breaks) { yield {line:line+text.slice(offset,match.index),ambiguous}; line=""; offset=match.index+match[0].length; }
    line+=text.slice(offset);
  };
  for await (const chunk of input) {
    const received=String(chunk);
    if (!inPaste && !buffered && ((received.match(/\r\n|\r|\n/g) ?? []).length > 1 || /\r\n|\r|\n/.test(received) && !/(?:\r\n|\r|\n)$/.test(received))) {
      yield {line:"",ambiguous:true}; continue;
    }
    buffered+=received;
    while (buffered) {
      if (inPaste) {
        const close=buffered.indexOf(end);
        if (close < 0) { buffered=buffered.slice(-Math.max(0,end.length-1)); break; }
        buffered=buffered.slice(close+end.length); inPaste=false; line="";
        yield {line:"",ambiguous:true};
        continue;
      }
      const open=buffered.indexOf(start);
      const safe=open < 0 ? Math.max(0,buffered.length-(start.length-1)) : open;
      const text=buffered.slice(0,safe);
      buffered=buffered.slice(safe);
      if (text) for await (const entry of emitLines(text,false)) yield entry;
      if (open < 0) break;
      buffered=buffered.slice(start.length); inPaste=true; line="";
    }
  }
  if (inPaste) { yield {line:"",ambiguous:true}; return; }
  if (buffered) for await (const entry of emitLines(buffered,false)) yield entry;
  if (line) yield {line,ambiguous:false};
}
function renderChat(reply, json, emit) {
  if (json) return emit({type:"json",value:reply});
  if (reply.kind === "control") {
    emit({type:"text",value:"\n╔═ TRUSTED LOCAL CONTROL ═╗\n"+oneLine(reply)+"\n╚═ END TRUSTED CONTROL ═╝\n"});
    return;
  }
  if (reply.kind === "conversation") {
    for (const line of sanitizeUntrustedTerminalText(reply.text).split("\n")) emit({type:"text",value:"[UNTRUSTED PROVIDER] "+line+"\n"});
    if (reply.proposal) { emit({type:"text",value:"Proposed action: "+reply.proposal.tool+" [LOCAL TOOL] "+oneLine(reply.proposal.arguments)+"\n"}); emit({type:"text",value:"[LOCAL TOOL RESULT] "+oneLine(reply.result)+"\n"}); if(reply.citations?.length) emit({type:"text",value:"[LOCAL EVIDENCE/CITATION] "+oneLine(reply.citations)+"\n"}); }
    if (reply.approvalSummary) emit({type:"text",value:"\n╔═ TRUSTED LOCAL APPROVAL ═╗\n"+oneLine(reply.approvalSummary)+"\n╚═ END TRUSTED APPROVAL ═╝\n"});
    return;
  }
  if (reply.kind === "proposal") {
    emit({type:"text",value:"Proposed action: "+reply.tool+" [LOCAL TOOL] "+oneLine(reply.arguments)+"\n"});
    emit({type:"text",value:"[LOCAL TOOL RESULT] "+oneLine(reply.result)+"\n"});
    if (reply.citations?.length) emit({type:"text",value:"[LOCAL EVIDENCE/CITATION] "+oneLine(reply.citations)+"\n"});
    if (reply.approvalSummary) emit({type:"text",value:"\n╔═ TRUSTED LOCAL APPROVAL ═╗\n"+oneLine(reply.approvalSummary)+"\n╚═ END TRUSTED APPROVAL ═╝\n"});
    return;
  }
  emit({type:"text",value:"[LOCAL LIMITATION/REFUSAL] "+oneLine(reply.result)+"\n"});
}

export async function runChatCli(argv, { emit = () => {}, provider = createMockProvider(), stdin = process.stdin, trustedInput = stdin.isTTY === true } = {}) {
  const rootIndex=argv.indexOf("--root"), root=rootIndex < 0 ? null : argv[rootIndex+1];
  const json=argv.includes("--json"), inputIndex=argv.indexOf("--input"), supplied=inputIndex < 0 ? null : argv[inputIndex+1];
  if (!root) { emit({type:"error",value:"l2b chat requires an explicit --root <project-root>\n"}); return {exitCode:2}; }
  const providerIndex=argv.indexOf("--provider"), selected=providerIndex < 0 ? null : argv[providerIndex+1], modelIndex=argv.indexOf("--model"), model=modelIndex < 0 ? null : argv[modelIndex+1];
  if (selected && selected !== "openai") { emit({type:"error",value:"Only --provider openai is available; mock is local and default.\n"}); return {exitCode:2}; }
  if (selected === "openai") {
    if (!model || model.startsWith("--")) { emit({type:"error",value:"--provider openai requires an explicit --model <model-id>\n"}); return {exitCode:2}; }
    try { provider=createOpenAIProvider({model}); } catch(error) { emit({type:"error",value:"Chat startup refused: "+error.message+"\n"}); return {exitCode:2}; }
    if (!json) emit({type:"text",value:"Network-backed OpenAI session selected. It may send conversation text, a fixed developer instruction, six local tool schemas, and bounded redacted local results. No project files, credentials, environment values, or absolute paths are sent. API usage may incur charges.\n"});
  }
  let session; try { session=await createChatSession({root,provider}); } catch(error) { emit({type:"error",value:"Chat startup refused: "+error.message+"\n"}); return {exitCode:2}; }
  if (!json) emit({type:"text",value:"Logic2Board M1 local chat — model tools are read/preview-only; mutation, evidence, and rollback controls are accepted only from this interactive local terminal.\nAuthorized root: "+session.root+"\n"+chatUsage()});
  const turn=async (line, interactive) => { if (["exit","quit"].includes(line.trim().toLowerCase())) { await cancelPendingAuthorizations(session,"session_exit"); return false; } if (line.trim().toLowerCase()==="help") { emit({type:"text",value:chatUsage()}); return true; } if (line.trim().toLowerCase()==="status") { emit({type:json?"json":"text",value:json?{sessionId:session.id,authorizedRoot:session.root}:"Status: session, root, provider, and model are frozen; local approvals are single-use and time-bounded.\n"}); return true; } renderChat(await handleLocalHumanInput(session,line,{trusted:interactive && trustedInput && !json}),json,emit); return true; };
  if (supplied !== null) { await turn(supplied,false); await cancelPendingAuthorizations(session,"non_interactive_end"); return {exitCode:0,sessionId:session.id}; }
  for await (const entry of localInputLines(stdin)) {
    if (entry.ambiguous) {
      await cancelPendingAuthorizations(session,"multiline_or_paste_input");
      renderChat({kind:"control",trusted:true,operation:"control",status:"rejected",message:"Multiline or pasted input was rejected and pending authorization was cancelled."},json,emit);
      continue;
    }
    if (!await turn(entry.line,true)) break;
  }
  await cancelPendingAuthorizations(session,"eof");
  if (!json) emit({type:"text",value:"Chat session ended cleanly.\n"});
  return {exitCode:0,sessionId:session.id};
}

export async function runCli(argv, { emit = () => {} } = {}) {
  const [command, ...argumentsList] = argv;
  const json = value => { emit({ type:"json", value }); return value; };
  const progressEnabled = argumentsList.includes("--progress");
  const onProgress = progressEnabled
    ? event => emit({ type:"progress", value:event })
    : undefined;
  const option = name => { const index = argumentsList.indexOf(name); return index < 0 ? null : argumentsList[index + 1] ?? null; };
  if (!command || ["--help", "-h"].includes(command)) {
    emit({ type:"text", value:usage()+"\n" }); return { exitCode:command ? 0 : 1 };
  }
  if (command === "chat") return runChatCli(argumentsList, {emit});
  let input = {}, context = {};
  if (["inspect", "maturity", "validate"].includes(command)) {
    const paths = argumentsList.filter(arg => !["--json", "--progress"].includes(arg));
    if (paths.length !== 1 || paths[0].startsWith("--")) return { output:json({tool:"logic2board",command,status:"error",message:"Exactly one input path is required. "+usage()}), exitCode:2 };
    input = { path:paths[0] };
  } else if (command === "doctor") {
    const explicit = option("--kicad-cli");
    if (argumentsList.includes("--kicad-cli") && !explicit) { emit({ type:"error", value:"--kicad-cli requires a path\n" }); return { exitCode:1 }; }
    input = explicit ? { kicadCli:explicit } : {};
  } else if (["preview", "apply", "rollback", "evidence"].includes(command)) {
    const root = option("--root");
    if (!root) return { output:json({tool:"logic2board",command,outcome:"fail",message:"--root is required for all mutation operations"}), exitCode:2 };
    context = { allowedRoots:[root] };
    if (command === "preview") input = { operation:argumentsList[0], source:option("--source"), reference:option("--reference"), position:{ x:Number(option("--x")), y:Number(option("--y")) } };
    else if (command === "apply") input = { planId:argumentsList[0] };
    else input = { transactionId:argumentsList[0] };
  } else if (command !== "compatibility") {
    emit({ type:"error", value:"Unknown command: "+command+"\n"+usage()+"\n" }); return { exitCode:1 };
  }
  if (onProgress) context.onProgress = onProgress;
  const result = await runM0Command(command, input, context);
  json(result.output);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runCli(process.argv.slice(2), { emit:item => {
    if (item.type === "json") process.stdout.write(JSON.stringify(item.value,null,2)+"\n");
    else if (item.type === "progress") process.stderr.write(`[progress] ${item.value.command}: ${item.value.stage}${item.value.detail ? ` (${item.value.detail})` : ""}\n`);
    else (item.type === "error" ? process.stderr : process.stdout).write(item.value);
  }});
  process.exitCode = result.exitCode;
}
