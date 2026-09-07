import {mkdtemp,writeFile,readFile,rm,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,basename,extname} from "node:path";
import {execFile} from "node:child_process";
import {discoverKiCad} from "../../compatibility/src/kicad-capabilities.mjs";
import {readNative} from "../../kicad-file-adapter/src/read.mjs";
import {finding} from "../../project-model/src/model.mjs";

export function runBounded(executable,args) {
  return new Promise(resolve=>execFile(executable,args,{shell:false,windowsHide:true,timeout:20000,maxBuffer:2_000_000},(error,stdout,stderr)=>resolve({ok:!error,stdout,stderr,error:error?.message??null})));
}
/** Native CLI only sees private copies. No source path is ever passed to KiCad. */
export async function exportSnapshotNetlist({schematicBytes,projectBytes=null,source,projectSource=null,cli=null,discover=discoverKiCad,runner=runBounded}) {
  let directory=null;
  const fail=message=>({result:null,findings:[finding("native_netlist_unavailable","unknown",message,"Provide a supported CLI through L2B_KICAD_CLI or inspect an existing native s-expression .net export.")]});
  try {
    if (schematicBytes.toString().includes("${") || projectBytes?.toString().includes("${")) return fail("Text variables require original project context and are not exported from a snapshot");
    const selected=cli ?? (await discover()).selected;
    if(!selected || selected.support?.status==="unsupported") return fail("No supported native CLI is available for schematic netlist export");
    const help=await runner(selected.executable,["sch","export","netlist","--help"]);
    if(!help.ok || !help.stdout.includes("kicadsexpr")) return fail("CLI does not demonstrate kicadsexpr netlist export");
    directory=await mkdtemp(join(tmpdir(),"logic2board-inspect-"));
    const inputName=basename(source.id),stem=basename(inputName,extname(inputName));
    const input=join(directory,inputName),output=join(directory,stem+".net");
    await writeFile(input,schematicBytes,{flag:"wx"});
    if(projectBytes) await writeFile(join(directory,stem+".kicad_pro"),projectBytes,{flag:"wx"});
    const args=["sch","export","netlist","--format","kicadsexpr","--output",output,input];
    const run=await runner(selected.executable,args);
    if(!run.ok) return fail("Native netlist export failed: "+(run.stderr || run.error || "nonzero exit"));
    const info=await stat(output);
    if(!info.isFile() || info.size>16_000_000) return fail("Native netlist output exceeds the supported size");
    const bytes=await readFile(output),text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
    const result=readNative(text,{sourceId:source.id+"#native-netlist",bytes});
    if(!result.schematic || result.findings.some(f=>["blocked","conflicting"].includes(f.state))) return fail("Native CLI produced an unsupported or inconsistent netlist");
    result.source.nativeToolVersion=selected.version?.normalized??null;
    result.source.validationPath="isolated-native-netlist-export";
    result.source.derivedFrom=[source,...(projectSource?[projectSource]:[])].map(s=>({sourceId:s.id,sha256:s.sha256}));
    result.source.invocation={executable:selected.executable,args:["sch","export","netlist","--format","kicadsexpr","--output","<temporary-netlist>","<snapshot-schematic>"]};
    result.findings=result.findings.filter(f=>f.code!=="unbound_export");
    result.schematic.connectivity.state="verified";
    return {result,findings:[]};
  } catch(error) {return fail("Native snapshot export failed: "+error.message);}
  finally {if(directory) await rm(directory,{recursive:true,force:true});}
}
