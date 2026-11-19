import { createHash } from 'node:crypto';
import { openSync, writeFileSync, fsyncSync, closeSync } from 'node:fs';
import { TARGET, MIGRATIONS } from './policy.mjs';
import { createProcessDiagnostics, safeDiagnostic } from './diagnostics.mjs';
export const CONFIRMATION = 'authorize-local-guest-diagnostic-once';
export const ORIGINAL_SHA256 = '33a6792809f0f2a876c9db0a286cfb6ae81b4985066518dea6563c8491e6acc9';
export const ORIGINAL_PATH = TARGET.root+'\\operations\\guest-attempt.json';
export const ATTEMPT_PATH = TARGET.root+'\\operations\\guest-diagnostic-attempt-1.json';
export const RESULT_PATH = TARGET.root+'\\operations\\guest-diagnostic-result-1.json';
export const BINDING = Object.freeze({host:TARGET.host,port:TARGET.port,database:TARGET.database,role:TARGET.role,cluster:TARGET.cluster,systemIdentifier:'7709853024154839136',certHash:'aa23d40c052a88d1819c467c2e0197ac7f9509a7bf24808335d8d8d691d480b9',schemaHash:'7abc7461f54bc5aaaa3a0a8e16465492e45a2ea481382c4aff63614d3dd8e1e7',initialHash:MIGRATIONS[0].hash,guestHash:MIGRATIONS[1].hash});
function requireValue(condition){if(!condition)throw new Error('DIAGNOSTIC_POLICY_REJECTED');}
export function verifyOriginal(bytes) {
  requireValue(bytes instanceof Uint8Array && createHash('sha256').update(bytes).digest('hex')===ORIGINAL_SHA256);
  const value=JSON.parse(Buffer.from(bytes).toString('utf8'));
  requireValue(value.status==='FAILED_OR_UNCERTAIN' && value.stage==='restricted guest-only migration deployment' && value.test==='none');
}
function verifyProof(proof,states){
  requireValue(proof && Object.keys(proof).length===Object.keys(BINDING).length+1 && Object.entries(BINDING).every(([key,value])=>proof[key]===value) && states.includes(proof.state));
}
// Atomic exclusive creation is the cross-process lock. Partial/failed writes consume the attempt.
// No unlink/reset/retry operation exists here. io is injected only by offline fault tests.
export function writeExclusive(path,value,io={openSync,writeFileSync,fsyncSync,closeSync}) {
  const fd=io.openSync(path,'wx',0o600);
  try{io.writeFileSync(fd,JSON.stringify(value,null,2),'utf8');io.fsyncSync(fd);}finally{io.closeSync(fd);}
}
export function reservation(){return {version:1,status:'RESERVED',originalMarkerSha256:ORIGINAL_SHA256,binding:{...BINDING},migration:MIGRATIONS[1].name};}
// Trusted runtime supplies fixed-target adapters. This module never opens a socket or executes a command.
export async function runDiagnosticAttempt(confirmation,adapters) {
  requireValue(confirmation===CONFIRMATION);
  verifyOriginal(await adapters.readOriginal());
  verifyProof(await adapters.preflight(),['FOUNDATION_ONLY']);
  await adapters.reserve(reservation()); // Exactly one winner, including across independent processes.
  try{
    verifyOriginal(await adapters.readOriginal());
    verifyProof(await adapters.preflight(),['FOUNDATION_ONLY']);
    verifyOriginal(await adapters.readOriginal());
  }catch{throw new Error('RESERVED_ATTEMPT_STOPPED_BEFORE_DEPLOY');}
  let diagnostic;
  try{diagnostic=safeDiagnostic(await adapters.deploy());}
  catch{const unknown=createProcessDiagnostics();unknown.close(null,null);diagnostic=unknown.snapshot();}
  let databaseState='UNAVAILABLE';
  try{const proof=await adapters.reconcile();verifyProof(proof,['FOUNDATION_ONLY','GUEST_APPLIED','UNEXPECTED']);databaseState=proof.state;}catch{/* Preserve uncertainty without exposing callback errors. */}
  let originalPreserved=false;
  try{verifyOriginal(await adapters.readOriginal());originalPreserved=true;}catch{/* No second deployment or cleanup. */}
  const status=originalPreserved && diagnostic.outcome==='SUCCEEDED' && databaseState==='GUEST_APPLIED'?'VERIFIED_SUCCESS':'FAILED_OR_UNCERTAIN';
  const result={version:1,status,originalMarkerSha256:ORIGINAL_SHA256,binding:{...BINDING},diagnostic:safeDiagnostic(diagnostic),databaseState,originalPreserved};
  await adapters.saveResult(result); // Append-only separate receipt; reservation remains forever.
  return result;
}