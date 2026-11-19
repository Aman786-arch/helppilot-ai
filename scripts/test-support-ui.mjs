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
