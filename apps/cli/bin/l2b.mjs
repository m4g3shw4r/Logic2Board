#!/usr/bin/env node
import { discoverKiCad, executableCandidates } from "../../../packages/compatibility/src/kicad-capabilities.mjs";
import { validateStagedPcbWithKiCad } from "../../../packages/kicad-cli-adapter/src/pcb-validation.mjs";
import { runReadCommand } from "../../../packages/core/src/service.mjs";
import { previewMutation, applyMutation, rollbackMutation } from "../../../packages/transactions/src/service.mjs";

function usage() {
  return ["Usage:","  l2b doctor [--kicad-cli <path>]","  l2b compatibility","  l2b inspect <path> [--json]","  l2b maturity <path> [--json]","  l2b validate <path> [--json]","  l2b preview move_footprint --source <pcb> --reference <ref> --x <mm> --y <mm> --root <project-root>","  l2b apply <plan-id> --root <project-root>","  l2b rollback <transaction-id> --root <project-root>"].join("\n");
}
function json(value) { process.stdout.write(JSON.stringify(value,null,2)+"\n"); }
const [command,...argumentsList] = process.argv.slice(2);
if (!command || ["--help","-h"].includes(command)) {
  process.stdout.write(usage()+"\n"); process.exitCode=command?0:1;
} else if (["inspect","maturity","validate"].includes(command)) {
  const paths = argumentsList.filter(arg=>arg!=="--json");
  if(paths.length!==1 || paths[0].startsWith("--")) {
    json({tool:"logic2board",command,status:"error",message:"Exactly one input path is required. "+usage()}); process.exitCode=2;
  } else {
    const result=await runReadCommand(command,paths[0]);
    json(result.output); process.exitCode=result.exitCode;
  }
} else if (command === "doctor") {
  const index = argumentsList.indexOf("--kicad-cli");
  const explicit = index >= 0 ? argumentsList[index + 1] : null;
  if (index >= 0 && !explicit) {
    process.stderr.write("--kicad-cli requires a path\n"); process.exitCode = 1;
  } else {
    const result = await discoverKiCad({candidates:explicit?[explicit]:executableCandidates()});
    json({tool:"logic2board",command:"doctor",selected:result.selected,attempts:result.attempts,diagnostics:result.diagnostics??[]});
    process.exitCode=result.selected?0:2;
  }
} else if(command === "compatibility") {
  json({tool:"logic2board",command:"compatibility",policy:"Operation support is enabled only after runtime detection and fixture verification.",generations:{
    "10":"primary; mutations require preview and round-trip proof",
    "9":"secondary; mutations require preview and round-trip proof",
    "8":"provisional; read-only until operation proof exists",
    "7":"provisional; read-only until operation proof exists",
    "6":"experimental inspection only",
    "other":"unsupported"
  }});
} else if (["preview", "apply", "rollback"].includes(command)) {
  const option = name => { const index = argumentsList.indexOf(name); return index < 0 ? null : argumentsList[index + 1] ?? null; };
  const root = option("--root");
  if (!root) { json({ tool:"logic2board", command, outcome:"fail", message:"--root is required for all mutation operations" }); process.exitCode=2; }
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
    else output = await rollbackMutation(argumentsList[0], { allowedRoots:[root] });
    json({tool:"logic2board",command,...output}); process.exitCode=output.outcome === "pass" ? 0 : 2;
  }
} else {
  process.stderr.write("Unknown command: "+command+"\n"+usage()+"\n"); process.exitCode=1;
}
