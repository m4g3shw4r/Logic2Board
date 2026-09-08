#!/usr/bin/env node
import { McpServer, parseJSONRPCMessage, serializeMessage } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import * as z from "zod/v4";
import { canonicalRoots } from "../../../packages/transactions/src/path-policy.mjs";
import { runM0Command } from "../../../packages/core/src/command-service.mjs";

const strict = shape => z.strictObject(shape);
const schemas = Object.freeze({
  doctor: strict({}),
  compatibility: strict({}),
  inspect: strict({ path:z.string().min(1).describe("File or project directory within a host-authorized root") }),
  maturity: strict({ path:z.string().min(1).describe("File or project directory within a host-authorized root") }),
  validate: strict({ path:z.string().min(1).describe("File or project directory within a host-authorized root") }),
  preview: strict({ operation:z.literal("move_footprint"), source:z.string().min(1), reference:z.string().min(1), position:strict({ x:z.number().finite(), y:z.number().finite() }) }),
  apply: strict({ planId:z.string().min(1) }),
  rollback: strict({ transactionId:z.string().min(1) }),
  evidence: strict({ transactionId:z.string().min(1) })
});
const descriptions = Object.freeze({
  doctor:"Discover KiCad and report exact observed capabilities.", compatibility:"Report evidence-derived KiCad compatibility.",
  inspect:"Inspect a bounded KiCad project without changing it.", maturity:"Classify schematic and PCB maturity conservatively.", validate:"Run bounded structural, parity, native-optional, and evidence checks.",
  preview:"Preview the sole M0 move_footprint mutation without source writes.", apply:"Apply the exact immutable preview plan transactionally.",
  rollback:"Restore the exact preceding state for a transaction.", evidence:"Emit hash-bound evidence for an applied transaction."
});

class StrictStdioTransport {
  constructor(stdin = process.stdin, stdout = process.stdout) {
    this.stdin = stdin; this.stdout = stdout; this.buffer = Buffer.alloc(0); this.started = false; this.closed = false;
  }
  async start() {
    if (this.started) throw new Error("Stdio transport already started");
    this.started = true;
    this.data = chunk => this.receive(chunk);
    this.inputError = error => this.onerror?.(error);
    this.outputError = error => this.onerror?.(error);
    this.end = () => this.close().catch(error => this.onerror?.(error));
    this.stdin.on("data",this.data); this.stdin.on("error",this.inputError); this.stdin.on("end",this.end); this.stdout.on("error",this.outputError);
  }
  receive(chunk) {
    this.buffer = Buffer.concat([this.buffer,chunk]);
    if (this.buffer.length > 10*1024*1024) { this.protocolError(-32600,"Invalid Request"); this.close().catch(()=>{}); return; }
    while (true) {
      const newline = this.buffer.indexOf("\n"); if (newline < 0) return;
      const line = this.buffer.toString("utf8",0,newline).replace(/\r$/,""); this.buffer = this.buffer.subarray(newline+1);
      if (!line) continue;
      try { this.onmessage?.(parseJSONRPCMessage(JSON.parse(line))); }
      catch (error) { this.protocolError(error instanceof SyntaxError ? -32700 : -32600,error instanceof SyntaxError ? "Parse error" : "Invalid Request"); }
    }
  }
  protocolError(code,message) { this.send({jsonrpc:"2.0",id:null,error:{code,message}}).catch(error=>this.onerror?.(error)); }
  async send(message) { if (this.closed) throw new Error("Stdio transport is closed"); if (!this.stdout.write(serializeMessage(message))) await once(this.stdout,"drain"); }
  async close() {
    if (this.closed) return; this.closed=true;
    this.stdin.off("data",this.data); this.stdin.off("error",this.inputError); this.stdin.off("end",this.end); this.stdout.off("error",this.outputError);
    this.buffer=Buffer.alloc(0); if (this.stdin.listenerCount("data")===0) this.stdin.pause(); this.onclose?.();
  }
}

function parseHostOptions(argv) {
  const roots = []; let kicadCli = null;
  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index], value = argv[index + 1];
    if (option === "--allowed-root" && value) { roots.push(value); index += 1; }
    else if (option === "--kicad-cli" && value) { kicadCli = value; index += 1; }
    else throw new Error("Usage: l2b-mcp --allowed-root <project-root> [--allowed-root <project-root> ...] [--kicad-cli <path>]");
  }
  if (!roots.length) throw new Error("At least one host-authorized --allowed-root is required");
  return { roots, kicadCli };
}

export function createM0Server(context) {
  const server = new McpServer({ name:"logic2board-m0", version:"0.1.0" }, { instructions:"Bounded M0 KiCad services. Filesystem authority is fixed by the server host." });
  for (const [name, inputSchema] of Object.entries(schemas)) {
    server.registerTool(name, { description:descriptions[name], inputSchema }, async input => {
      const executed = await runM0Command(name, input, context);
      const output = executed.output;
      const failed = output?.outcome === "fail" || output?.outcome === "error" || output?.status === "error";
      return { content:[{ type:"text", text:JSON.stringify(output) }], structuredContent:output, ...(failed ? { isError:true } : {}) };
    });
  }
  return server;
}

export async function main(argv = process.argv.slice(2)) {
  try {
    const options = parseHostOptions(argv);
    const allowedRoots = await canonicalRoots(options.roots);
    const context = Object.freeze({ allowedRoots:Object.freeze([...allowedRoots]), ...(options.kicadCli ? { kicadCli:options.kicadCli } : {}) });
    const transport = new StrictStdioTransport();
    serveStdio(() => createM0Server(context), { legacy:"serve", transport, onerror:error => {
      process.stderr.write("Logic2Board MCP transport error: "+error.message+"\n");
    }});
  } catch (error) {
    process.stderr.write("Logic2Board MCP startup failed: "+error.message+"\n");
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
