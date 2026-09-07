#!/usr/bin/env node
import { discoverKiCad, executableCandidates } from "../../../packages/compatibility/src/kicad-capabilities.mjs";
import { validateStagedPcbWithKiCad } from "../../../packages/kicad-cli-adapter/src/pcb-validation.mjs";
import { runReadCommand } from "../../../packages/core/src/service.mjs";
import { previewMutation, applyMutation, rollbackMutation } from "../../../packages/transactions/src/service.mjs";
import { emitTransactionEvidence } from "../../../packages/evidence/src/manifest.mjs";
import { pathToFileURL } from "node:url";

function usage() {
  return ["Usage:","  l2b doctor [--kicad-cli <path>]","  l2b compatibility","  l2b inspect <path> [--json]","  l2b maturity <path> [--json]","  l2b validate <path> [--json]","  l2b preview move_footprint --source <pcb> --reference <ref> --x <mm> --y <mm> --root <project-root>","  l2b apply <plan-id> --root <project-root>","  l2b rollback <transaction-id> --root <project-root>","  l2b evidence <transaction-id> --root <project-root>"].join("\n");
}
export async function runCli(argv, { emit = () => {} } = {}) {
const [command,...argumentsList] = argv;
const json = value => { emit({ type:"json", value }); return value; };
if (!command || ["--help","-h"].includes(command)) {
  emit({ type:"text", value:usage()+"\n" }); return { exitCode:command?0:1 };
} else if (["inspect","maturity","validate"].includes(command)) {
  const paths = argumentsList.filter(arg=>arg!=="--json");
  if(paths.length!==1 || paths[0].startsWith("--")) {
    return { output:json({tool:"logic2board",command,status:"error",message:"Exactly one input path is required. "+usage()}), exitCode:2 };
  } else {
    const result=await runReadCommand(command,paths[0]);
    return { output:json(result.output), exitCode:result.exitCode };
  }
} else if (command === "doctor") {
  const index = argumentsList.indexOf("--kicad-cli");
  const explicit = index >= 0 ? argumentsList[index + 1] : null;
  if (index >= 0 && !explicit) {
    emit({ type:"error", value:"--kicad-cli requires a path\n" }); return { exitCode:1 };
  } else {
    const result = await discoverKiCad({candidates:explicit?[explicit]:executableCandidates()});
    return { output:json({tool:"logic2board",command:"doctor",selected:result.selected,attempts:result.attempts,diagnostics:result.diagnostics??[]}), exitCode:result.selected?0:2 };
  }
} else if(command === "compatibility") {
  return { output:json({tool:"logic2board",command:"compatibility",policy:"Operation support is enabled only after runtime detection and fixture verification.",generations:{
    "10":"primary; mutations require preview and round-trip proof",
    "9":"secondary; mutations require preview and round-trip proof",
    "8":"provisional; read-only until operation proof exists",
    "7":"provisional; read-only until operation proof exists",
    "6":"experimental inspection only",
    "other":"unsupported"
  }}), exitCode:0 };
} else if (["preview", "apply", "rollback", "evidence"].includes(command)) {
  const option = name => { const index = argumentsList.indexOf(name); return index < 0 ? null : argumentsList[index + 1] ?? null; };
  const root = option("--root");
  if (!root) return { output:json({ tool:"logic2board", command, outcome:"fail", message:"--root is required for all mutation operations" }), exitCode:2 };
  else {
    let output;
    if (command === "preview") output = await previewMutation({ operation: argumentsList[0], source: option("--source"), reference: option("--reference"), position: { x: Number(option("--x")), y: Number(option("--y")) } }, { allowedRoots:[root] });
    else if (command === "apply") {
      const selected = (await discoverKiCad()).selected;
      const nativeValidate = selected?.capabilities.pcb_drc
        ? stage => validateStagedPcbWithKiCad({ executable:selected.executable, version:selected.version.normalized, source:stage })
        : undefined;
      output = await applyMutation(argumentsList[0], { allowedRoots:[root], nativeValidate });
    }
    else if (command === "rollback") output = await rollbackMutation(argumentsList[0], { allowedRoots:[root] });
    else {
      try { output = await emitTransactionEvidence(argumentsList[0], { allowedRoots:[root] }); }
      catch (error) { output = { outcome:"fail", message:error.message, maturity:"blocked" }; }
    }
    return { output:json({tool:"logic2board",command,...output}), exitCode:output.outcome === "pass" ? 0 : 2 };
  }
} else {
  emit({ type:"error", value:"Unknown command: "+command+"\n"+usage()+"\n" }); return { exitCode:1 };
}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runCli(process.argv.slice(2), { emit:item => {
    if (item.type === "json") process.stdout.write(JSON.stringify(item.value,null,2)+"\n");
    else (item.type === "error" ? process.stderr : process.stdout).write(item.value);
  }});
  process.exitCode = result.exitCode;
}
