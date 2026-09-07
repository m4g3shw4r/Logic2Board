import {readdirSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
function files(dir) {
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(join(dir,entry.name)):entry.name.endsWith(".mjs")?[join(dir,entry.name)]:[]);
}
const paths=["apps","packages","scripts","tests","fixtures/ir"].flatMap(files);
for(const path of paths) {
  const run=spawnSync(process.execPath,["--check",path],{stdio:"inherit"});
  if(run.status!==0) {process.exitCode=run.status??1;break;}
}
if(!process.exitCode) console.log("Syntax checks passed for "+paths.length+" JavaScript modules.");
