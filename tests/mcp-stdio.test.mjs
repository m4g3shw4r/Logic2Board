import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runM0Command, M0_COMMANDS } from "../packages/core/src/command-service.mjs";

const entry = resolve("apps/mcp-server/bin/l2b-mcp.mjs");
const fixture = resolve("fixtures/kicad/synthetic/pair.kicad_pcb");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function stdioClient(root) {
  const child = spawn(process.execPath, [entry, "--allowed-root", root, "--kicad-cli", join(root, "missing-kicad-cli")], { stdio:["pipe", "pipe", "pipe"], windowsHide:true });
  let nextId = 1, stdout = "", stderr = "";
  const pending = new Map(), messages = [];
  child.stdout.setEncoding("utf8"); child.stderr.setEncoding("utf8");
  child.stderr.on("data", chunk => { stderr += chunk; });
  child.stdout.on("data", chunk => {
    stdout += chunk;
    while (stdout.includes("\n")) {
      const index = stdout.indexOf("\n"), line = stdout.slice(0,index); stdout = stdout.slice(index+1);
      if (!line) continue;
      const message = JSON.parse(line); messages.push(message);
      if (Object.hasOwn(message,"id") && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
    }
  });
  const send = message => child.stdin.write(JSON.stringify(message)+"\n");
  const request = (method, params = {}) => new Promise((resolveRequest, reject) => {
    const id = nextId++; pending.set(id, resolveRequest); send({jsonrpc:"2.0",id,method,params});
    setTimeout(() => { if (pending.delete(id)) reject(new Error("Timed out waiting for "+method)); }, 15000).unref();
  });
  const initialize = async () => {
    const response = await request("initialize", { protocolVersion:"2025-06-18", capabilities:{}, clientInfo:{name:"logic2board-test",version:"1.0.0"} });
    assert.equal(response.result.protocolVersion,"2025-06-18");
    assert.ok(response.result.capabilities.tools);
    send({jsonrpc:"2.0",method:"notifications/initialized",params:{}});
    return response;
  };
  return { child, request, send, initialize, messages, stderr:() => stderr, remainder:() => stdout };
}

const structured = response => {
  assert.equal(response.error, undefined);
  assert.ok(response.result);
  assert.deepEqual(JSON.parse(response.result.content[0].text), response.result.structuredContent);
  return response.result.structuredContent;
};

test("spawned MCP server completes lifecycle, advertises exact schemas, and exercises all nine shared services", async () => {
  const root = await mkdtemp(join(tmpdir(),"l2b-mcp-workflow-")), source = join(root,"generic.kicad_pcb");
  const original = await readFile(fixture); await writeFile(source,original);
  const client = stdioClient(root);
  try {
    await client.initialize();
    const listed = await client.request("tools/list");
    const tools = listed.result.tools;
    assert.deepEqual(tools.map(tool=>tool.name),M0_COMMANDS);
    const required = {doctor:[],compatibility:[],inspect:["path"],maturity:["path"],validate:["path"],preview:["operation","source","reference","position"],apply:["planId"],rollback:["transactionId"],evidence:["transactionId"]};
    for (const tool of tools) {
      assert.equal(tool.inputSchema.type,"object");
      assert.equal(tool.inputSchema.additionalProperties,false);
      assert.deepEqual([...tool.inputSchema.required ?? []].sort(),[...required[tool.name]].sort());
      assert.equal(Object.hasOwn(tool.inputSchema.properties,"allowedRoots"),false);
      assert.equal(Object.hasOwn(tool.inputSchema.properties,"root"),false);
    }

    const doctor = structured(await client.request("tools/call",{name:"doctor",arguments:{}}));
    assert.equal(doctor.command,"doctor"); assert.equal(doctor.selected,null);
    assert.deepEqual(doctor,(await runM0Command("doctor",{},{allowedRoots:[root],kicadCli:join(root,"missing-kicad-cli")})).output);
    const compatibility = structured(await client.request("tools/call",{name:"compatibility",arguments:{}}));
    assert.equal(compatibility.command,"compatibility"); assert.equal(compatibility.generations["10"].mutation.maturity,"insufficient_evidence");
    assert.deepEqual(compatibility,(await runM0Command("compatibility",{},{allowedRoots:[root],kicadCli:join(root,"missing-kicad-cli")})).output);
    for (const name of ["inspect","maturity","validate"]) {
      const output = structured(await client.request("tools/call",{name,arguments:{path:source}}));
      assert.equal(output.command,name);
      const direct = await runM0Command(name,{path:source},{allowedRoots:[root]});
      assert.deepEqual(output,direct.output);
    }

    const beforePreview = await readFile(source);
    const previewInput = {operation:"move_footprint",source,reference:"R1",position:{x:12,y:13}};
    const preview = structured(await client.request("tools/call",{name:"preview",arguments:previewInput}));
    assert.equal(preview.outcome,"pass"); assert.deepEqual(await readFile(source),beforePreview);
    const applied = structured(await client.request("tools/call",{name:"apply",arguments:{planId:preview.planId}}));
    assert.equal(applied.outcome,"pass"); assert.notEqual(digest(await readFile(source)),digest(original));
    const evidence = structured(await client.request("tools/call",{name:"evidence",arguments:{transactionId:applied.transaction.transactionId}}));
    assert.equal(evidence.outcome,"pass"); assert.equal(evidence.freshness.state,"fresh"); assert.equal(evidence.manifest.readiness,"insufficient_evidence");
    const rollback = structured(await client.request("tools/call",{name:"rollback",arguments:{transactionId:applied.transaction.transactionId}}));
    assert.equal(rollback.outcome,"pass"); assert.deepEqual(await readFile(source),original);
    const stale = structured(await client.request("tools/call",{name:"evidence",arguments:{transactionId:applied.transaction.transactionId}}));
    assert.equal(stale.outcome,"fail"); assert.match(stale.message,/stale/);

    const unsupportedSource = join(root,"unsupported.kicad_pcb");
    await writeFile(unsupportedSource,(await readFile(fixture,"utf8")).replace("20260206","20240108"));
    const unsupported = structured(await client.request("tools/call",{name:"preview",arguments:{...previewInput,source:unsupportedSource}}));
    assert.equal(unsupported.outcome,"unsupported");
    assert.equal(client.stderr(),""); assert.equal(client.remainder(),"");
  } finally {
    client.child.stdin.end();
    const exit = await new Promise(resolveExit => client.child.once("exit",(code,signal)=>resolveExit({code,signal})));
    assert.deepEqual(exit,{code:0,signal:null});
    await rm(root,{recursive:true,force:true});
  }
});

test("spawned MCP server rejects escapes, authority injection, malformed JSON, unknown tools, and invalid arguments without crashing", async () => {
  const root = await mkdtemp(join(tmpdir(),"l2b-mcp-errors-")), outside = await mkdtemp(join(tmpdir(),"l2b-mcp-outside-"));
  const source = join(root,"generic.kicad_pcb"), outsideSource = join(outside,"outside.kicad_pcb");
  await writeFile(source,await readFile(fixture)); await writeFile(outsideSource,await readFile(fixture));
  const client = stdioClient(root);
  try {
    await client.initialize();
    client.child.stdin.write("{malformed json}\n");
    await new Promise(resolveWait => setTimeout(resolveWait,250));
    const parseError = client.messages.find(message => message.error?.code === -32700);
    assert.ok(parseError);
    client.child.stdin.write(JSON.stringify({hello:"world"})+"\n");
    await new Promise(resolveWait => setTimeout(resolveWait,100));
    assert.ok(client.messages.find(message => message.error?.code === -32600));
    const escape = structured(await client.request("tools/call",{name:"inspect",arguments:{path:outsideSource}}));
    assert.equal(escape.outcome,"fail"); assert.match(escape.message,/escapes allowed project roots/);
    for (const name of M0_COMMANDS) {
      const rejected = await client.request("tools/call",{name,arguments:{allowedRoots:[outside]}});
      assert.ok(rejected.error || rejected.result?.isError,name+" must reject root-authority injection");
    }
    const unknown = await client.request("tools/call",{name:"shell",arguments:{}});
    assert.equal(unknown.error.code,-32602);
    for (const name of ["inspect","maturity","validate","preview","apply","rollback","evidence"]) {
      const invalid = await client.request("tools/call",{name,arguments:{}});
      assert.ok(invalid.error || invalid.result?.isError,name+" must reject invalid arguments");
    }
    const preview = structured(await client.request("tools/call",{name:"preview",arguments:{operation:"move_footprint",source,reference:"R1",position:{x:12,y:13}}}));
    await writeFile(source,(await readFile(source,"utf8")).replace("(at 10 10)","(at 11 10)"));
    const stale = structured(await client.request("tools/call",{name:"apply",arguments:{planId:preview.planId}}));
    assert.equal(stale.outcome,"fail"); assert.match(stale.message,/Stale plan/);
    const alive = structured(await client.request("tools/call",{name:"doctor",arguments:{}}));
    assert.equal(alive.command,"doctor"); assert.equal(client.stderr(),""); assert.equal(client.remainder(),"");
  } finally {
    client.child.stdin.end(); await new Promise(resolveExit => client.child.once("exit",resolveExit));
    await rm(root,{recursive:true,force:true}); await rm(outside,{recursive:true,force:true});
  }
});

test("MCP startup refuses missing host roots on stderr without protocol output", async () => {
  const child = spawn(process.execPath,[entry],{stdio:["pipe","pipe","pipe"],windowsHide:true});
  let stdout="",stderr=""; child.stdout.on("data",chunk=>{stdout+=chunk;}); child.stderr.on("data",chunk=>{stderr+=chunk;});
  const code = await new Promise(resolveExit=>child.once("exit",resolveExit));
  assert.equal(code,2); assert.equal(stdout,""); assert.match(stderr,/host-authorized --allowed-root is required/);
});
