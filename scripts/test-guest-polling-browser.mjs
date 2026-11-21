import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';
test('default guest polling schedules and cleans up with real browser-native timers',async()=>{
const output='artifacts/guest-polling-tests';
const polling=ts.transpileModule(readFileSync('lib/guest-polling.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace('export function startGuestPolling','function startGuestPolling');
let browser,socket;const pending=new Map();let sequence=0;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const command=(method,params={})=>new Promise((yes,no)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);no(Error('LOCAL_BROWSER_TIMEOUT'));},20000);pending.set(id,{yes,no,timer});socket.send(JSON.stringify({id,method,params}));});
try{
 const exe=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);if(!exe)throw Error('LOCAL_BROWSER_UNAVAILABLE');
 const portServer=createServer();await new Promise(r=>portServer.listen(0,'127.0.0.1',r));const port=portServer.address().port;await new Promise(r=>portServer.close(r));
 const profile=resolve('.browser-profile','polling-timer-proof-'+randomUUID());mkdirSync(profile,{recursive:true});
 browser=spawn(exe,['--headless=new','--incognito','--no-first-run','--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--disable-extensions','--disable-gpu','--remote-debugging-address=127.0.0.1','--remote-debugging-port='+port,'--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});browser.unref();
 let target;const end=Date.now()+60000;
 while(Date.now()<end){try{target=(await(await fetch('http://127.0.0.1:'+port+'/json',{signal:AbortSignal.timeout(1000)})).json()).find(t=>t.type==='page');if(target)break;}catch{}await delay(100);}
 if(!target)throw Error('LOCAL_BROWSER_STARTUP_TIMEOUT');
 socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((yes,no)=>{socket.addEventListener('open',yes,{once:true});socket.addEventListener('error',no,{once:true});});
 socket.addEventListener('message',event=>{const m=JSON.parse(event.data);if(!m.id)return;const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.no(Error('LOCAL_BROWSER_COMMAND_FAILED')):p.yes(m.result);});
 const r=await command('Runtime.evaluate',{expression:`(()=>{${polling};Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});const result={};const borrowed={setTimer:window.setTimeout,clearTimer:window.clearTimeout};
 try{const id=borrowed.setTimer(()=>{},60000);window.clearTimeout(id);result.borrowedSet='OK';}catch(e){result.borrowedSet=e.name+': '+e.message;}
 const id=window.setTimeout(()=>{},60000);try{borrowed.clearTimer(id);result.borrowedClear='OK';}catch(e){result.borrowedClear=e.name+': '+e.message;}finally{window.clearTimeout(id);}
 try{const stop=startGuestPolling(async()=>{},()=>{},()=>false);result.pollerStart='OK';try{stop();result.pollerCleanup='OK';}catch(e){result.pollerCleanup=e.name+': '+e.message;}}catch(e){result.pollerStart=e.name+': '+e.message;result.pollerStack=e.stack.split('\\n').slice(0,5);}
 return result;})()`,returnByValue:true});
 if(r.exceptionDetails)throw Error('LOCAL_BROWSER_EVALUATION_FAILED');
 const result={...r.result.value,productionRequests:0,applicationWrites:0};
 assert.match(result.borrowedSet,/TypeError: Illegal invocation/);assert.match(result.borrowedClear,/TypeError: Illegal invocation/);
 assert.equal(result.pollerStart,'OK');assert.equal(result.pollerCleanup,'OK');
 mkdirSync(output,{recursive:true});writeFileSync(output+'/native-browser-result.json',JSON.stringify(result,null,2));
}finally{
 if(socket?.readyState===WebSocket.OPEN)await command('Browser.close').catch(()=>{});socket?.close();for(const p of pending.values())clearTimeout(p.timer);pending.clear();browser?.kill();
}

});
