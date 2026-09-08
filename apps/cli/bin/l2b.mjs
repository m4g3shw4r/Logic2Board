#!/usr/bin/env node
import { runM0Command } from "../../../packages/core/src/command-service.mjs";
import { pathToFileURL } from "node:url";
import { createInterface } from "node:readline";
import { createChatSession, chatTurn } from "../../../packages/chat/src/service.mjs";
import { createMockProvider } from "../../../packages/model-providers/src/mock-provider.mjs";
import { createOpenAIProvider } from "../../../packages/model-providers/src/openai-provider.mjs";

function usage() {
  return ["Usage:","  l2b chat --root <project-root> [--mock] [--json] [--input <request>]","  l2b chat --root <project-root> --provider openai --model <model-id> [--json] [--input <request>]","  l2b doctor [--kicad-cli <path>]","  l2b compatibility","  l2b inspect <path> [--json]","  l2b maturity <path> [--json]","  l2b validate <path> [--json]","  l2b preview move_footprint --source <pcb> --reference <ref> --x <mm> --y <mm> --root <project-root>","  l2b apply <plan-id> --root <project-root>","  l2b rollback <transaction-id> --root <project-root>","  l2b evidence <transaction-id> --root <project-root>"].join("\n");
}

function chatUsage() { return "M1 local chat: doctor, compatibility, inspect [path], maturity [path], validate [path], preview <pcb> <ref> <x> <y>; help; exit.\n"; }
function renderChat(reply, json, emit) {
  if (json) return emit({type:"json",value:reply});
  if (reply.kind === "conversation") {
    emit({type:"text",value:"Conversation: "+reply.text+"\n"});
    if (reply.proposal) { emit({type:"text",value:"Proposed action: "+reply.proposal.tool+" "+JSON.stringify(reply.proposal.arguments)+"\n"}); emit({type:"text",value:"Tool result: "+JSON.stringify(reply.result)+"\n"}); if(reply.citations?.length) emit({type:"text",value:"Evidence/citation: "+JSON.stringify(reply.citations)+"\n"}); }
    return;
  }
  if (reply.kind === "proposal") {
    emit({type:"text",value:"Proposed action: "+reply.tool+" "+JSON.stringify(reply.arguments)+"\n"});
    emit({type:"text",value:"Tool result: "+JSON.stringify(reply.result)+"\n"});
    if (reply.citations?.length) emit({type:"text",value:"Evidence/citation: "+JSON.stringify(reply.citations)+"\n"});
    return;
  }
  emit({type:"text",value:"Limitation/refusal: "+JSON.stringify(reply.result)+"\n"});
}

export async function runChatCli(argv, { emit = () => {}, provider = createMockProvider(), stdin = process.stdin } = {}) {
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
  if (!json) emit({type:"text",value:"Logic2Board M1 local-chat foundation — read-only except preview runtime plans and local session history.\nAuthorized root: "+session.root+"\n"+chatUsage()});
  const turn=async line => { if (["exit","quit"].includes(line.trim().toLowerCase())) return false; if (line.trim().toLowerCase()==="help") { emit({type:"text",value:chatUsage()}); return true; } if (line.trim().toLowerCase()==="status") { emit({type:json?"json":"text",value:json?{sessionId:session.id,authorizedRoot:session.root}:"Status: authorized root is frozen for this session.\n"}); return true; } renderChat(await chatTurn(session,line),json,emit); return true; };
  if (supplied !== null) { await turn(supplied); return {exitCode:0,sessionId:session.id}; }
  const readline=createInterface({input:stdin,terminal:false});
  for await (const line of readline) if (!await turn(line)) break;
  if (!json) emit({type:"text",value:"Chat session ended cleanly.\n"});
  return {exitCode:0,sessionId:session.id};
}

export async function runCli(argv, { emit = () => {} } = {}) {
  const [command, ...argumentsList] = argv;
  const json = value => { emit({ type:"json", value }); return value; };
  const option = name => { const index = argumentsList.indexOf(name); return index < 0 ? null : argumentsList[index + 1] ?? null; };
  if (!command || ["--help", "-h"].includes(command)) {
    emit({ type:"text", value:usage()+"\n" }); return { exitCode:command ? 0 : 1 };
  }
  if (command === "chat") return runChatCli(argumentsList, {emit});
  let input = {}, context = {};
  if (["inspect", "maturity", "validate"].includes(command)) {
    const paths = argumentsList.filter(arg => arg !== "--json");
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
  const result = await runM0Command(command, input, context);
  json(result.output);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runCli(process.argv.slice(2), { emit:item => {
    if (item.type === "json") process.stdout.write(JSON.stringify(item.value,null,2)+"\n");
    else (item.type === "error" ? process.stderr : process.stdout).write(item.value);
  }});
  process.exitCode = result.exitCode;
}
