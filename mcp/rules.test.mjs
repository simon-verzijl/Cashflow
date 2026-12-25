// Node 24, isolated socket and in-memory storage. No access to live Cashflow.
import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {mkdtempSync,mkdirSync,rmSync} from "node:fs";
import {createServer} from "node:net";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";

test("regels via MCP",async t=>{
  const hook=registerHooks({resolve(s,c,next){
    if(s==="./storage")return next("data:text/javascript,export function saveRules(){} export const saveCategories=null,saveTransactions=null");
    return next(s==="./categorize"?s+".ts":s);
  }});
  t.after(()=>hook.deregister());
  const {execute}=await import("../src/commands.ts");
  const state={rules:[],write:true,categories:[{id:"a",name:"Auto"}],
    transactions:["Q-Park","Q PARK","Q1Park"].map((counterparty,i)=>({counterparty,id:String(i),amount:-1,date:"2026-01-01"})),
    setRules(rows){this.rules=rows}};
  const home=mkdtempSync("/tmp/cf-");
  const dir=home+"/Library/Application Support/Cashflow-MCP";
  mkdirSync(dir,{recursive:true});
  const server=createServer(socket=>socket.once("data",async data=>{
    try {socket.end(JSON.stringify(await execute(JSON.parse(data),state)))}
    catch(e){socket.end(JSON.stringify({error:e.message}))}
  }));
  const client=new Client({name:"test",version:"1"});
  t.after(async()=>{await client.close();server.close();rmSync(home,{recursive:true,force:true})});
  await new Promise(resolve=>server.listen(dir+"/app.sock",resolve));
  await client.connect(new StdioClientTransport({command:process.execPath,args:[import.meta.dirname+"/server.mjs"],env:{HOME:home}}));
  async function call(name,args,error=false){
    const r=await client.callTool({name,arguments:args});
    assert.equal(!!r.isError,error,r.content[0].text);
    return JSON.parse(r.content[0].text);
  }
  const pattern={waarde:"Q[- ]Park",regex:true};
  assert.equal((await call("regel_voorbeeld",pattern)).aantal,2);
  assert.equal((await call("regel_voorbeeld",{waarde:"Q\\DPark",regex:true})).aantal,2);
  assert.equal((await call("regel_voorbeeld",{...pattern,regex:false})).aantal,0);
  const add=waarde=>call("regel_toevoegen",{categorie:"Auto",waarde});
  await add("A");
  const {id}=await call("regel_toevoegen",{categorie:"Auto",...pattern});
  await add("B");
  await call("regel_wijzigen",{id,waarde:"["},true);
  assert.equal(state.rules[1].value,pattern.waarde);
  assert.equal((await call("regel_wijzigen",{id,waarde:"Q.Park"})).regex,true);
  assert.equal((await call("regel_wijzigen",{id,regex:false})).regex,false);
  state.write=false;
  await call("regel_verwijderen",{id},true);
  state.write=true;
  await call("regel_verwijderen",{id});
  await call("regel_verwijderen",{id},true);
  assert.deepEqual(state.rules.map(r=>[r.value,r.priority]),[["A",1],["B",2]]);
});
