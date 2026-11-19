import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
for(const file of ["components/icon.tsx","components/support/inbox-frame.tsx","components/support/conversation-history.tsx"]){const destination=resolve("artifacts/support-ui-tests",file.replace(/\.tsx$/, ".mjs"));mkdirSync(dirname(destination),{recursive:true});const output=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;writeFileSync(destination,output.replace(/(from\s*["'])(\.[^"']+)(["'])/g,"$1$2.mjs$3").replaceAll('from "next/link"','from "next/link.js"').replaceAll('from "@/components/icon"','from "../icon.mjs"').replace(/import ["']\.\/support\.css["'];?/g,""));}
const {InboxFrame}=await import(pathToFileURL(resolve("artifacts/support-ui-tests/components/support/inbox-frame.mjs")).href);
const {ConversationHistory}=await import(pathToFileURL(resolve("artifacts/support-ui-tests/components/support/conversation-history.mjs")).href);
test("real inbox frame carries workspace selection and keeps demo navigation separate",()=>{const html=renderToStaticMarkup(React.createElement(InboxFrame,{workspaceId:"workspace-a",workspaceName:"Company A",workspaces:[{workspaceId:"workspace-a",workspace:{name:"Company A"}},{workspaceId:"workspace-b",workspace:{name:"Company B"}}]},"Inbox content"));assert.match(html,/Company A/);assert.match(html,/action="\/app\/inbox"/);assert.match(html,/href="\/app\?workspace=workspace-a"/);assert.match(html,/href="\/demo\/inbox"/);assert.match(html,/aria-current="page"/);});
test("history renders agent/customer/system attribution and escapes untrusted content",()=>{const messages=["AGENT","CUSTOMER","SYSTEM"].map((senderType,i)=>({id:String(i),senderType,content:i===0?"<script>unsafe()</script>":"Plain text",createdAt:new Date("2026-01-01T12:00:00Z"),memberSender:senderType==="AGENT"?{user:{name:"Agent Name"}}:null}));const html=renderToStaticMarkup(React.createElement(ConversationHistory,{messages,customerName:"Customer Name"}));assert.match(html,/Agent Name/);assert.match(html,/Customer Name/);assert.match(html,/System/);assert.ok(!html.includes("<script>"));assert.match(html,/&lt;script&gt;/);assert.match(html,/dateTime="2026-01-01T12:00:00.000Z"/i);});

// Render the real composer against inert action exports; no server runtime or provider is loaded.
const composerDir=resolve("artifacts/support-ui-tests/composer");mkdirSync(composerDir,{recursive:true});
writeFileSync(resolve(composerDir,"actions.mjs"),'export const newConversation=async()=>({});export const sendReply=async()=>({});export const changeStatus=async()=>({});export const suggestReply=async()=>{throw Error("NO_PROVIDER_IN_UI_TEST")};');
writeFileSync(resolve(composerDir,"validation.mjs"),ts.transpileModule(readFileSync("lib/support-validation.ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
writeFileSync(resolve(composerDir,"request.mjs"),ts.transpileModule(readFileSync("lib/reply-suggestion-request.ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
writeFileSync(resolve(composerDir,"forms.mjs"),ts.transpileModule(readFileSync("components/support/support-forms.tsx","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replaceAll('"@/app/app/inbox/actions"','"./actions.mjs"').replaceAll('"@/lib/support-validation"','"./validation.mjs"').replaceAll('"@/lib/reply-suggestion-request"','"./request.mjs"'));
const {AgentReplyForm}=await import(pathToFileURL(resolve(composerDir,"forms.mjs")).href);
test("AI composer is clearly disabled without a provider and preserves explicit send",()=>{
 const html=renderToStaticMarkup(React.createElement(AgentReplyForm,{workspaceId:"offline-workspace",conversationId:"offline-conversation"}));
 assert.match(html,/AI suggestions are unavailable/);assert.match(html,/<button type="button"[^>]*disabled=""[^>]*>Suggest reply<\/button>/);
 assert.match(html,/Send reply/);assert.match(html,/name="content"/);assert.ok(!html.includes("HELPPILOT_AI_API_KEY"));assert.ok(!html.includes("ai-reply-draft"));
});
test("configured composer offers a non-submit suggestion action and discloses external context use",()=>{
 const html=renderToStaticMarkup(React.createElement(AgentReplyForm,{workspaceId:"offline-workspace",conversationId:"offline-conversation",suggestionsEnabled:true}));
 const button=html.match(/<button type="button"[^>]*>Suggest reply<\/button>/)?.[0];
 assert.ok(button);assert.ok(!button.includes("disabled"));assert.match(html,/Recent saved messages are sent to your configured AI provider/);assert.match(html,/Review every suggestion before sending/);
 assert.ok(html.indexOf("Send reply")<html.indexOf("Suggest reply"));
});
const {requestReplyDraft}=await import(pathToFileURL(resolve(composerDir,"request.mjs")).href);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
test("client deadline settles pending requests and ignores late draft results",async()=>{
 let resolve;const results=[];let calls=0;requestReplyDraft(()=>{calls++;return new Promise(r=>{resolve=r})},r=>results.push(r),10);
 await pause(25);assert.equal(calls,1);assert.equal(results.length,1);assert.match(results[0].error,/timed out/);resolve({draft:"late"});await pause(5);assert.equal(results.length,1);
});
test("client success rejection and unmount cancellation settle safely without retry",async()=>{
 const success=[];requestReplyDraft(async()=>({draft:"Synthetic draft"}),r=>success.push(r),50);await pause(5);assert.deepEqual(success,[{draft:"Synthetic draft"}]);
 const errors=[];requestReplyDraft(async()=>{throw Error("PRIVATE_FAILURE")},r=>errors.push(r),50);await pause(5);assert.equal(errors.length,1);assert.ok(!JSON.stringify(errors).includes("PRIVATE"));
 let resolve;const cancelled=[];const cancel=requestReplyDraft(()=>new Promise(r=>{resolve=r}),r=>cancelled.push(r),10);await pause(1);cancel();resolve({draft:"late"});await pause(20);assert.deepEqual(cancelled,[]);
});

test("cancelled old attempt cannot overwrite a newer accepted draft",async()=>{
 let finish;const results=[];const cancel=requestReplyDraft(()=>new Promise(r=>{finish=r}),r=>results.push(r),100);cancel();requestReplyDraft(async()=>({draft:"New synthetic draft"}),r=>results.push(r),100);finish({draft:"Old late draft"});await pause(5);assert.deepEqual(results,[{draft:"New synthetic draft"}]);
});
