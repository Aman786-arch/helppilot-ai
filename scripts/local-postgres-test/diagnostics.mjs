// Pure, bounded, allowlist-only diagnostics. No process, filesystem, environment or network access.
const LIMIT = 65536;
const prismaCodes = new Set(['P1000','P1001','P1002','P1003','P1008','P1009','P1010','P1011','P1012','P1013','P1014','P1015','P1016','P1017','P1018','P3000','P3001','P3002','P3003','P3004','P3005','P3006','P3007','P3008','P3009','P3010','P3011','P3012','P3013','P3014','P3015','P3016','P3017','P3018','P3019','P3020','P3021','P3022','P3023','P3024']);
const sqlstates = new Set(['08000','08001','08003','08004','08006','08P01','25006','25P02','28000','28P01','3D000','3F000','42501','42P01','42704','42710','42P06','42P07','55P03','57014','57P01','57P03','53300','XX000']);
const nodeCodes = new Set(['ENOENT','EACCES','EPERM','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','EPIPE','ERR_TLS_CERT_ALTNAME_INVALID','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN']);
const signals = new Set(['SIGTERM','SIGKILL','SIGINT','SIGABRT','SIGSEGV','SIGBREAK']);
const moduleCodes = new Set(['ERR_MODULE_NOT_FOUND','MODULE_NOT_FOUND','ERR_REQUIRE_ESM','ERR_UNKNOWN_FILE_EXTENSION','ERR_PACKAGE_PATH_NOT_EXPORTED','ERR_PACKAGE_IMPORT_NOT_DEFINED','ERR_INVALID_MODULE_SPECIFIER','ERR_UNSUPPORTED_DIR_IMPORT','ERR_DLOPEN_FAILED']);
for(const code of moduleCodes)nodeCodes.add(code);
const allCodes = [...prismaCodes, ...sqlstates, ...nodeCodes];
const categories = new Set(['CONFIGURATION','ENGINE_STARTUP','MODULE_LOADING','CONNECTION_INITIALIZATION','UNKNOWN_FAILURE']);
const genericPrefixes = new Map([
  ['Error: Failed to load config','CONFIGURATION'],['Failed to load config','CONFIGURATION'],
  ['Error: Could not find a schema.prisma','CONFIGURATION'],['Error: Could not find a `schema.prisma`','CONFIGURATION'],
  ['Error: Schema engine error:','ENGINE_STARTUP'],['Error: Schema engine exited.','ENGINE_STARTUP'],
  ['Error: Cannot find module','MODULE_LOADING'],['Error: Cannot find package','MODULE_LOADING'],
  ["Error: Connection url is empty.",'CONFIGURATION'],['Error: Error connecting to database','CONNECTION_INITIALIZATION'],
  ["Error: Can't reach database server",'CONNECTION_INITIALIZATION'],['Error: Authentication failed','CONNECTION_INITIALIZATION'],
]);
function categoryFor(code){
  if(moduleCodes.has(code))return 'MODULE_LOADING';
  if(['P1012','P1013','P1015','P1016','P3019'].includes(code))return 'CONFIGURATION';
  if(/^(?:P100[0-3]|P1008|P1009|P101[0178]|08|28|3D)/.test(code) || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','ERR_TLS_CERT_ALTNAME_INVALID','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN'].includes(code))return 'CONNECTION_INITIALIZATION';
  return null;
}
// Match public renderer prefixes only. No arbitrary message characters survive between calls.
function genericScanner(accept){
  let options=[...genericPrefixes.keys()],position=0,leading=true,pending=null,escape=0,escapeLength=0;
  return {char(c){if(c==='\n'||c==='\r'){if(pending)accept(pending);options=[...genericPrefixes.keys()];position=0;leading=true;pending=null;escape=0;escapeLength=0;return;}if(escape===1){escape=c==='['?2:0;if(!escape)options=[];return;}if(escape===2){if(c==='m')escape=0;else if(!/[0-9;]/.test(c)||++escapeLength>16){options=[];pending=null;escape=0;}return;}if(c==='\x1b'){escape=1;escapeLength=0;return;}if(leading&&/[ \t]/.test(c))return;leading=false;if(pending){if(/[ \t:;'"`,.()]/.test(c))accept(pending);pending=null;options=[];return;}options=options.filter(p=>p[position]===c);position++;const match=options.find(p=>p.length===position);if(match)pending=genericPrefixes.get(match);},finish(){if(pending)accept(pending);},invalidate(){options=[];pending=null;}};
}
// Build only a bounded redacted JSON skeleton. Unknown keys/strings become "_";
// numbers become 0 after grammar validation. Raw messages/parameters never accumulate.
function engineScanner(accept,category){
  const publicStrings=['level','target','fields','error_code','code','sqlstate','ERROR','schema_engine::logger',...prismaCodes,...sqlstates];
  let skeleton='',invalid=false,inString=false,escaped=false,unicode=0,token='',stringPublic=true,number='',literal='',literalAt=0;
  function emit(s){if(skeleton.length+s.length>4096)invalid=true;else skeleton+=s;}
  function endNumber(){if(!['zero','int','fraction','exponentDigits'].includes(number))invalid=true;number='';emit('0');}
  function char(c){
    if(invalid)return;
    if(inString){
      if(unicode){if(!/[0-9a-fA-F]/.test(c))invalid=true;unicode--;return;}
      if(escaped){escaped=false;stringPublic=false;token='';if(c==='u')unicode=4;else if(!/["\\/bfnrt]/.test(c))invalid=true;return;}
      if(c==='\\'){escaped=true;return;}
      if(c==='"'){emit(JSON.stringify(stringPublic?token:'_'));inString=false;return;}
      if(c.charCodeAt(0)<32){invalid=true;return;}
      if(stringPublic){const next=token+c;if(publicStrings.some(s=>s.startsWith(next)))token=next;else{stringPublic=false;token='';}}return;
    }
    if(number){
      if(number==='sign' && /[0-9]/.test(c)){number=c==='0'?'zero':'int';return;}
      if(['int','fraction','exponentDigits'].includes(number)&&/[0-9]/.test(c))return;
      if(['zero','int'].includes(number)&&c==='.'){number='dot';return;}
      if(['zero','int','fraction'].includes(number)&&/[eE]/.test(c)){number='exponent';return;}
      if(number==='dot'&&/[0-9]/.test(c)){number='fraction';return;}
      if(number==='exponent'&&/[+-]/.test(c)){number='exponentSign';return;}
      if(['exponent','exponentSign'].includes(number)&&/[0-9]/.test(c)){number='exponentDigits';return;}
      if(/[0-9A-Za-z.+-]/.test(c)){invalid=true;return;}endNumber();
    }
    if(literal){if(c!==literal[literalAt++]){invalid=true;return;}if(literalAt===literal.length){emit(literal);literal='';}return;}
    if(c==='"'){inString=true;escaped=false;unicode=0;token='';stringPublic=true;return;}
    if(c==='-'||/[0-9]/.test(c)){number=c==='-'?'sign':c==='0'?'zero':'int';return;}
    if(/[tfn]/.test(c)){literal=c==='t'?'true':c==='f'?'false':'null';literalAt=1;return;}
    if(/[{}\[\],:\s]/.test(c)){emit(c);return;}invalid=true;
  }
  function finish(){
    if(number)endNumber();
    if(!invalid&&!inString&&!literal){try{
      // Reject duplicate identifier/context keys before JSON.parse can hide ambiguity.
      if(['level','target','fields','error_code','code','sqlstate'].some(key=>(skeleton.match(new RegExp('"'+key+'"\\s*:','g'))||[]).length>1))return;
      const record=JSON.parse(skeleton);
      if(record?.level!=='ERROR'||record?.target!=='schema_engine::logger'||!record.fields||typeof record.fields!=='object'||Array.isArray(record.fields))return;
      const identifiers=['error_code','code','sqlstate'].filter(key=>Object.hasOwn(record.fields,key));
      if(identifiers.length>1)return;
      if(identifiers.length===1){const key=identifiers[0],code=record.fields[key];if(typeof code!=='string'||!(key==='error_code'?prismaCodes:sqlstates).has(code))return;accept(code);}
      else category('ENGINE_STARTUP');
    }catch{/* Unsupported or malformed records expose nothing. */}}
  }
  return {char,finish,invalidate(){invalid=true;}};
}
const prefixes = ['Error:', 'Error code:', 'error_code:', 'SQLSTATE:', 'Database error code:', 'Error [', 'code:'];
const outcomes = new Set(['PENDING','UNCERTAIN_TIMEOUT','SPAWN_FAILED','TERMINATED','SUCCEEDED','UNCERTAIN_EXIT','FAILED']);
// Retain only public marker/code prefixes and metadata; never accumulate message text.
function scanner(accept) {
  let phase, prefix, token, quote, candidate, ambiguous, tail, tailInvalid, escape, escapeLength;
  function reset() { phase='leading';prefix='';token='';quote='';candidate=null;ambiguous=false;tail='';tailInvalid=false;escape=0;escapeLength=0; }
  function tailChar(char) {
    if(/[A-Za-z0-9_]/.test(char)) {
      if(!tailInvalid) { const next=tail+char;if(allCodes.some(code=>code.startsWith(next)))tail=next;else {tail='';tailInvalid=true;} }
    } else { if(allCodes.includes(tail))ambiguous=true;tail='';tailInvalid=false; }
  }
  function finish() {
    if(phase==='token' && !quote && allCodes.includes(token))candidate=token;
    if(phase==='afterQuote' && allCodes.includes(token))candidate=token;
    if(allCodes.includes(tail))ambiguous=true;
    if(candidate && !ambiguous && escape===0 && phase!=='invalid')accept(candidate);
    reset();
  }
  function char(char) {
    if(char==='\n'||char==='\r'){finish();return;}
    if(escape===1){if(char==='[')escape=2;else phase='invalid';if(char!=='[')escape=0;return;}
    if(escape===2){if(char==='m')escape=0;else if(!/[0-9;]/.test(char)||++escapeLength>16){phase='invalid';escape=0;}return;}
    if(char==='\x1b'){escape=1;escapeLength=0;return;}
    if(phase==='invalid')return;
    if(phase==='leading'){if(/[ \t]/.test(char))return;if(char==='P'){prefix='standalone';phase='token';}else phase='prefix';}
    if(phase==='prefix'){
      const next=prefix+char;
      if(!prefixes.some(p=>p.startsWith(next))){phase='invalid';prefix='';return;}
      prefix=next;if(prefixes.includes(prefix)){phase='beforeToken';if(prefix==='Error ['){quote=']';phase='token';}}return;
    }
    if(phase==='beforeToken'){
      if(/[ \t]/.test(char))return;
      if(char==='"'||char==="'"){quote=char;phase='token';return;}
      phase='token';
    }
    if(phase==='token'){
      if(quote && char===quote){if(!allCodes.includes(token)){phase='invalid';return;}phase='afterQuote';return;}
      if(!quote && /[ \t:]/.test(char)){
        if(!allCodes.includes(token)){phase='invalid';return;}
        candidate=token;phase='message';return;
      }
      const next=token+char;
      const allowed=prefix.startsWith('SQLSTATE')||prefix.startsWith('Database')?[...sqlstates]:prefix==='Error ['||prefix==='code:'?[...nodeCodes]:prefix==='standalone'?[...prismaCodes]:[...prismaCodes,...moduleCodes];
      if(!allowed.some(code=>code.startsWith(next))){phase='invalid';token='';return;}
      token=next;return;
    }
    if(phase==='afterQuote'){
      if(!(/[ \t:]/.test(char)||(prefix==='code:'&&char===','))){phase='invalid';return;}
      candidate=token;phase='message';return;
    }
    tailChar(char);
  }
  reset();return {char,finish,invalidate(){phase='invalid';candidate=null;}};
}
export function createProcessDiagnostics() {
  let truncated=false,closed=false,timedOut=false,spawnCode=null,exitStatus=null,signal=null;
  const prisma=new Set(),pg=new Set(),observedNode=new Set(),observedCategories=new Set();
  const accept=code=>{if(prismaCodes.has(code))prisma.add(code);else if(sqlstates.has(code))pg.add(code);else if(nodeCodes.has(code))observedNode.add(code);const category=categoryFor(code);if(category)observedCategories.add(category);};
  function stream(){return {count:0,scanner:scanner(accept),generic:genericScanner(c=>observedCategories.add(c)),engine:engineScanner(accept,c=>observedCategories.add(c))};}
  const streams={stdout:stream(),stderr:stream()};
  function append(name,chunk) {
    if(closed)return;
    const stream=streams[name];
    if(typeof chunk!=='string' && !(chunk instanceof Uint8Array))return;
    for(const value of chunk){
      if(stream.count++>=LIMIT){truncated=true;stream.scanner.invalidate();stream.generic.invalidate();stream.engine.invalidate();break;}
      const c=typeof value==='number'?String.fromCharCode(value):value;
      stream.scanner.char(c);stream.generic.char(c);
      if(c==='\n'||c==='\r'){stream.engine.finish();stream.engine=engineScanner(accept,category=>observedCategories.add(category));}else stream.engine.char(c);
    }
  }
  function snapshot(){
    const outcome=timedOut?'UNCERTAIN_TIMEOUT':spawnCode?'SPAWN_FAILED':!closed?'PENDING':signal?'TERMINATED':exitStatus===0?'SUCCEEDED':exitStatus===null?'UNCERTAIN_EXIT':'FAILED';
    const reportedCategories=new Set(observedCategories);
    if(spawnCode)reportedCategories.add(categoryFor(spawnCode)??'ENGINE_STARTUP');
    if(outcome!=='SUCCEEDED'&&outcome!=='PENDING'&&reportedCategories.size===0)reportedCategories.add('UNKNOWN_FAILURE');
    return Object.freeze({outcome,exitStatus,signal,nodeCode:spawnCode,prismaCodes:[...prisma].sort(),sqlstates:[...pg].sort(),nodeCodes:[...observedNode].sort(),categories:[...reportedCategories].sort(),outputTruncated:truncated,reconciliationRequired:outcome!=='SUCCEEDED'});
  }
  return Object.freeze({stdout(chunk){append('stdout',chunk)},stderr(chunk){append('stderr',chunk)},error(error){if(!closed)spawnCode=nodeCodes.has(error?.code)?error.code:'UNCLASSIFIED'},timeout(){if(!closed)timedOut=true},close(code,reason){if(closed)return;for(const s of Object.values(streams)){s.scanner.finish();s.generic.finish();s.engine.finish();}closed=true;exitStatus=Number.isInteger(code)&&code>=-2147483648&&code<=2147483647?code:null;signal=reason==null?null:signals.has(reason)?reason:'UNCLASSIFIED';},snapshot});
}
// Validate before persisting a receipt returned by any callback; never copy arbitrary properties.
export function safeDiagnostic(value) {
  const legacy=['outcome','exitStatus','signal','nodeCode','prismaCodes','sqlstates','outputTruncated','reconciliationRequired'];
  // Historical eight-field receipts remain readable; persisted evidence is never rewritten.
  if(value&&Object.keys(value).length===legacy.length&&legacy.every(k=>Object.hasOwn(value,k)))value={...value,nodeCodes:[],categories:value.outcome==='SUCCEEDED'||value.outcome==='PENDING'?[]:['UNKNOWN_FAILURE']};
  const keys=[...legacy,'nodeCodes','categories'];
  if(!value || Object.keys(value).length!==keys.length || !keys.every(k=>Object.hasOwn(value,k)) || !outcomes.has(value.outcome) || !(value.exitStatus===null || Number.isInteger(value.exitStatus)&&value.exitStatus>=-2147483648&&value.exitStatus<=2147483647) || !(value.signal===null || value.signal==='UNCLASSIFIED' || signals.has(value.signal)) || !(value.nodeCode===null || value.nodeCode==='UNCLASSIFIED'||nodeCodes.has(value.nodeCode)) || typeof value.outputTruncated!=='boolean' || value.reconciliationRequired!==(value.outcome!=='SUCCEEDED'))throw new Error('INVALID_DIAGNOSTIC');
  for(const [list,allow] of [[value.prismaCodes,prismaCodes],[value.sqlstates,sqlstates],[value.nodeCodes,nodeCodes],[value.categories,categories]])if(!Array.isArray(list)||list.length>allow.size||!list.every(v=>allow.has(v))||new Set(list).size!==list.length)throw new Error('INVALID_DIAGNOSTIC');
  if(value.outcome==='SUCCEEDED' && (value.exitStatus!==0 || value.signal!==null || value.nodeCode!==null || value.prismaCodes.length!==0 || value.sqlstates.length!==0 || value.nodeCodes.length!==0 || value.categories.length!==0 || value.outputTruncated))throw new Error('INVALID_DIAGNOSTIC');
  return Object.fromEntries(keys.map(key=>[key,Array.isArray(value[key])?[...value[key]]:value[key]]));
}