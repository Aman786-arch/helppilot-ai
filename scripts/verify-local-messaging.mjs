import assert from "node:assert/strict";
import http from "node:http";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {createBrowserSession} from "./browser-session.mjs";
const secret=JSON.parse(readFileSync(0,"utf8"));let browser,stage="preflight";const passed=[];
const origin="http://127.0.0.1:3100",slug="local-synthetic-support",other="local-synthetic-other";
async function ok(name,work){stage=name;await work();passed.push(name);console.log("PASS "+name);}
try{
 await ok("anonymous inbox redirects to sign-in",async()=>{const r=await fetch(origin+"/app/inbox",{redirect:"manual"});assert.ok([307,308].includes(r.status));assert.ok(r.headers.get("location").includes("/sign-in"));});
 await ok("host spoofing and forwarded remote clients rejected",async()=>{assert.equal(await new Promise((resolve,reject)=>{const q=http.get({host:"127.0.0.1",port:3100,path:"/chat/"+slug,headers:{Host:"remote.invalid"}},r=>{r.resume();r.on("end",()=>resolve(r.statusCode))});q.on("error",reject)}),403);for(const headers of [{"x-forwarded-for":"198.51.100.7"},{"x-forwarded-host":"remote.invalid"}])assert.equal((await fetch(origin+"/chat/"+slug,{headers})).status,403);});
 await ok("missing credentials forged tokens and hostile origins rejected",async()=>{
  for(const headers of [{},{"cookie":"hp_guest_"+slug+"="+"A".repeat(43)}])assert.equal((await fetch(origin+"/chat/"+slug+"/messages",{headers:{"sec-fetch-site":"same-origin",...headers}})).status,403);
  assert.equal((await fetch(origin+"/chat/"+slug+"/session",{method:"POST",headers:{"origin":"http://remote.invalid","content-type":"application/json"},body:"{}"})).status,403);
 });
 stage="browser startup";browser=await createBrowserSession(origin);
 const {navigate,check,input,click,evaluate,viewport}=browser;
 await viewport(1280,900);await navigate("/chat/"+slug);
 await check("document.querySelector('#guest-name')","customer start form available");
 const suffix=randomUUID().slice(0,8),first="Synthetic HTTP first message "+suffix,reply="Synthetic agent HTTP reply "+suffix,followup="Synthetic customer followup "+suffix;
 await input("#guest-name","Synthetic Browser Customer");await input("#guest-email","browser-"+suffix+"@helppilot-demo.invalid");await input("#guest-subject","Synthetic browser request "+suffix);await input("#guest-first",first);await click(".guest-start button[type=submit], .guest-start button");
 await check("document.querySelector('.guest-messages')?.textContent.includes("+JSON.stringify(first)+")","customer first message committed through UI");
 await browser.cdp("Page.reload");await check("document.querySelector('.guest-messages')?.textContent.includes("+JSON.stringify(first)+")","customer history survives refresh");
 await ok("guest cookie cannot authorize another workspace",async()=>{
  const response=await evaluate("fetch('/chat/"+other+"/messages',{headers:{'sec-fetch-site':'same-origin'}}).then(r=>r.status)");assert.equal(response,403);
 });
 stage="agent UI sign-in";await navigate("/sign-in");await input("#email","agent@helppilot-demo.invalid");await input("#password",secret.demoPassword);await click(".account-form button[type=submit]");
 await check("location.pathname==='/app' && document.body.textContent.includes('Synthetic Local Support')","real Better Auth sign-in and workspace dashboard");
 await navigate("/app/inbox");
 await check("document.querySelector('.support-list')?.textContent.includes("+JSON.stringify(first)+")","authenticated agent inbox sees customer message");
 const href=await evaluate("document.querySelector('.support-row').getAttribute('href')");
 await browser.cdp("Page.navigate",{url:origin+href});
 await check("document.querySelector('.support-thread')?.textContent.includes("+JSON.stringify(first)+")","agent conversation shows CUSTOMER message");
 stage="agent reply submit";await check("Object.keys(document.querySelector('#agent-reply')??{}).some(k=>k.startsWith('__reactProps'))","agent reply form hydrated");await input("#agent-reply",reply);await check("!document.querySelector('.support-composer button').disabled","agent composer accepts input");await click(".support-composer button");
 await check("document.querySelector('.support-thread')?.textContent.includes("+JSON.stringify(reply)+")","agent reply committed through authenticated server action");
 await navigate("/chat/"+slug);await check("document.querySelector('.guest-messages')?.textContent.includes("+JSON.stringify(reply)+")","customer sees persisted AGENT reply");
 stage="customer follow-up";await input("#guest-reply",followup);await click(".guest-composer button");
 await check("document.querySelector('.guest-messages')?.textContent.includes("+JSON.stringify(followup)+")","customer follow-up committed");
 await browser.cdp("Page.reload");await check("document.querySelector('.guest-messages')?.textContent.includes("+JSON.stringify(followup)+")","two-way history survives another refresh");
 await viewport(390,844,true);await check("document.documentElement.scrollWidth<=innerWidth","mobile customer chat fits viewport");
 await navigate("/app/inbox");await check("document.querySelector('.support-list')?.textContent.includes("+JSON.stringify(followup)+")","agent sees customer follow-up after refresh");
 await click(".account-user form button");await check("location.pathname==='/sign-in'","real sign-out deletes session and returns to sign-in");
 await browser.cdp("Network.clearBrowserCookies");
 writeFileSync("artifacts/local-mvp-browser-result.json",JSON.stringify({status:"PASS",httpChecks:passed,customerAgentCustomer:true,committedPersistence:true,authenticatedSignIn:true,signOut:true,syntheticSuffix:suffix},null,2));
 console.log("PASS local MVP browser and HTTP messaging. Synthetic rows retained for demo.");
}catch(error){console.log("BLOCKED local MVP test stage: "+stage+"; category: "+(error?.message?.startsWith("Timed out:")?"ASSERTION_TIMEOUT":"DOM_OR_TRANSPORT_FAILURE")+". Raw error suppressed; no automatic write retry.");process.exitCode=1;}
finally{secret.demoPassword=undefined;browser?.close();}