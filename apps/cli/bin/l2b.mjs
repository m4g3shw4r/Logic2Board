#!/usr/bin/env node
import { runM0Command } from "../../../packages/core/src/command-service.mjs";
import { pathToFileURL } from "node:url";

function usage() {
  return ["Usage:","  l2b doctor [--kicad-cli <path>]","  l2b compatibility","  l2b inspect <path> [--json]","  l2b maturity <path> [--json]","  l2b validate <path> [--json]","  l2b preview move_footprint --source <pcb> --reference <ref> --x <mm> --y <mm> --root <project-root>","  l2b apply <plan-id> --root <project-root>","  l2b rollback <transaction-id> --root <project-root>","  l2b evidence <transaction-id> --root <project-root>"].join("\n");
}

export async function runCli(argv, { emit = () => {} } = {}) {
  const [command, ...argumentsList] = argv;
  const json = value => { emit({ type:"json", value }); return value; };
  const option = name => { const index = argumentsList.indexOf(name); return index < 0 ? null : argumentsList[index + 1] ?? null; };
  if (!command || ["--help", "-h"].includes(command)) {
    emit({ type:"text", value:usage()+"\n" }); return { exitCode:command ? 0 : 1 };
  }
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
