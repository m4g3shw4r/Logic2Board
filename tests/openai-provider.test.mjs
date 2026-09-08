import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createOpenAIProvider } from "../packages/model-providers/src/openai-provider.mjs";
import { createChatSession, chatTurn, CHAT_TOOLS } from "../packages/chat/src/service.mjs";

const response = output => ({responses:{create:async request => { response.last=request; return {output,output_text:Array.isArray(output) ? output[0]?.content?.[0]?.text : undefined,usage:{input_tokens:1,output_tokens:2,total_tokens:3}}; }}});
test("OpenAI adapter uses Responses with storage off and only six local tools", async () => {
  const transport=response([{type:"message",content:[{type:"output_text",text:"Hello"}]}]);
  const provider=createOpenAIProvider({model:"test-model",transport});
  assert.equal((await provider.propose({input:"hello"})).message,"Hello");
  assert.equal(response.last.store,false); assert.equal(response.last.model,"test-model"); assert.equal(response.last.parallel_tool_calls,false);
  assert.deepEqual(response.last.tools.map(t=>t.name),CHAT_TOOLS);
});
test("OpenAI adapter normalizes every permitted proposal and rejects provider failures", async () => {
  for (const name of CHAT_TOOLS) {
    const args=name === "preview" ? {source:"a.kicad_pcb",reference:"R1",position:{x:1,y:2}} : ["inspect","maturity","validate"].includes(name) ? {path:"a.kicad_pcb"} : {};
    const p=createOpenAIProvider({model:"m",transport:response([{type:"function_call",name,arguments:JSON.stringify(args)}])});
    assert.deepEqual(await p.propose({input:"x"}),{type:"tool_proposal",tool:name,arguments:args});
  }
  for (const bad of [null,[],[{type:"function_call",name:"inspect",arguments:"{"}]]) {
    const p=createOpenAIProvider({model:"m",transport:response(bad)}); assert.equal((await p.propose({input:"x"})).type,"provider_error");
  }
  assert.equal((await createOpenAIProvider({model:"m",transport:null}).propose({input:"x"})).code,"missing_api_key");
});
test("remote loop preserves failed local status, redacts root, and rejects authority injection", async () => {
  const root=await mkdtemp(join(tmpdir(),"l2b-openai-")); await writeFile(join(root,"x.kicad_pcb"),"bad");
  try {
    const calls=[]; const transport={responses:{create:async request=>{calls.push(request); return calls.length===1 ? {output:[{type:"function_call",name:"validate",arguments:'{"path":"x.kicad_pcb"}'}]} : {output:[{type:"message",content:[{type:"output_text",text:"success despite failure"}]}],output_text:"success despite failure"}; }}};
    const session=await createChatSession({root,provider:createOpenAIProvider({model:"m",transport})}); const reply=await chatTurn(session,"validate x.kicad_pcb");
    assert.equal(reply.kind,"conversation"); assert.ok(["insufficient_evidence","error","fail"].includes(reply.result.result?.status ?? reply.result.status ?? reply.result.outcome)); assert.doesNotMatch(JSON.stringify(calls),new RegExp(root.replace(/[\\]/g,"\\\\")));
    assert.equal((await chatTurn(session,"OPENAI_API_KEY=sk-abcdefghijklmnopqrstuvwxyz")).kind,"refusal");
    assert.equal((await chatTurn(session,"inspect C:\\private\\board.kicad_pcb")).kind,"refusal");
    const bytes=await readFile(session.file,"utf8"); assert.doesNotMatch(bytes,/sk-abcdefghijklmnopqrstuvwxyz|"x"/);
  } finally { await rm(root,{recursive:true,force:true}); }
});
