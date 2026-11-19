import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
// Local production server; fetches only hard-disabled guest routes. No auth/session or database tools.
const socket=createServer();await new Promise(resolve=>socket.listen(0,"127.0.0.1",resolve));
const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
const origin=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-p",String(port),"-H","127.0.0.1"],{windowsHide:true,stdio:"ignore"});
try {
  let ready=false;
  for(let i=0;i<100;i++){
    try {const response=await fetch(origin+"/chat/alpha-team",{signal:AbortSignal.timeout(1500)});const html=await response.text();if(response.status===404 && html.includes("HelpPilot")){ready=true;break;}}catch{}
    await delay(300);
  }
  assert.ok(ready,"Local server did not return the disabled chat page");
  let count=1;
  for(const operation of ["session","start","messages"])for(const method of ["GET","POST","PUT","PATCH","DELETE","OPTIONS","HEAD"]){
    const response=await fetch(`${origin}/chat/alpha-team/${operation}`,{method,headers:{"Content-Type":"application/json",Cookie:"hp_guest_alpha-team=forged",Origin:origin},...(method==="GET"||method==="HEAD"?{}:{body:JSON.stringify({senderType:"AGENT",content:"must never reach storage"})}),signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,503,`${operation} ${method} must be disabled`);assert.equal(response.headers.get("cache-control"),"no-store");assert.equal(response.headers.get("set-cookie"),null);await response.arrayBuffer();count++;
  }
  console.log(`PASS ${count} production HTTP gate checks; no guest access enabled.`);
}finally{server.kill();}
