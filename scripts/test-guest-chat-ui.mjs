import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync,readFileSync,writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
mkdirSync("artifacts/guest-chat-ui",{recursive:true});
writeFileSync(resolve("artifacts/guest-chat-ui/polling.mjs"),ts.transpileModule(readFileSync("lib/guest-polling.ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
const file=resolve("artifacts/guest-chat-ui/customer-chat.mjs");
for(const name of ["customer-chat","start-fields"]){
  const source=readFileSync(`components/customer-chat/${name}.tsx`,"utf8");
  const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  writeFileSync(resolve(`artifacts/guest-chat-ui/${name}.mjs`),compiled.replace(/^import ["'][^"']+\.css["'];?$/gm,"").replaceAll('"./start-fields"','"./start-fields.mjs"').replaceAll('"next/link"','"next/link.js"').replaceAll('"@/lib/guest-polling"','"./polling.mjs"'));
}
const {CustomerChat,ChatHistory}=await import(pathToFileURL(file).href);
const {NewCustomerFields}=await import(pathToFileURL(resolve("artifacts/guest-chat-ui/start-fields.mjs")).href);
const view={workspaceName:"Offline Workspace",customerName:"Customer One",subject:"An offline question",status:"OPEN",older:null,messages:[
  {id:"1",content:"<script>alert('unsafe')</script>",senderType:"CUSTOMER",senderName:"Customer One",createdAt:"2026-11-19T12:00:00.000Z"},
  {id:"2",content:"A real agent reply",senderType:"AGENT",senderName:"Agent Mira",createdAt:"2026-11-19T12:01:00.000Z"},
]};
// Inert review artifact, generated from the real components. No scripts, requests or submissions.
const css=readFileSync("app/globals.css","utf8").replace(/^@import.*$/gm,"")+readFileSync("components/customer-chat/customer-chat.css","utf8");
const preview=renderToStaticMarkup(React.createElement(CustomerChat,{workspaceSlug:"alpha-team",initialView:view}));
const fields=renderToStaticMarkup(React.createElement(NewCustomerFields,{busy:false}));
writeFileSync("artifacts/guest-chat-ui/preview.html",`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"><title>HelpPilot customer chat — inert offline preview</title><style>${css}</style></head><body><p style="text-align:center;padding:15px">Fictional offline visual preview. Forms are inert; scripts and network access are blocked.</p><main class="guest-chat"><section class="guest-card"><div class="guest-heading"><h1>Start a conversation</h1></div><form class="guest-start">${fields}</form></section></main>${preview.replace(/href="[^"]*"/g,'href="#"')}</body></html>`);
test("customer UI renders honest loading and local synthetic-demo messaging without credentials",()=>{
  const html=renderToStaticMarkup(React.createElement(CustomerChat,{workspaceSlug:"alpha-team"}));
  assert.ok(html.includes("Local development")); assert.ok(html.includes("synthetic demo")); assert.ok(html.includes('role="status"')); assert.ok(!html.includes("hp_guest_"));
});
test("controlled production UI does not claim to be a local demo",()=>{
  const html=renderToStaticMarkup(React.createElement(CustomerChat,{workspaceSlug:"helppilot-acceptance-test-20261120",production:true}));
  assert.match(html,/Controlled customer chat test/);assert.ok(!html.includes("Local development"));
});
test("new-customer form has accessible contact, subject and bounded first-message fields",()=>{
  const html=renderToStaticMarkup(React.createElement(NewCustomerFields,{busy:false}));
  for(const name of ["name","email","subject","content"])assert.ok(html.includes(`name="${name}"`));
  for(const id of ["guest-name","guest-email","guest-subject","guest-first"])assert.ok(html.includes(`for="${id}"`));
  assert.ok(html.includes('maxLength="5000"'));assert.ok(html.includes('type="email"'));assert.ok(html.includes("Start conversation"));
  assert.ok(renderToStaticMarkup(React.createElement(NewCustomerFields,{busy:true})).includes('disabled=""'));
});
test("conversation view includes a labelled composer, accurate attribution and escaped content",()=>{
  const html=renderToStaticMarkup(React.createElement(CustomerChat,{workspaceSlug:"alpha-team",initialView:view}));
  assert.ok(html.includes('for="guest-reply"')); assert.ok(html.includes("Refresh messages")); assert.ok(html.includes("Agent Mira")); assert.ok(html.includes("Customer One")); assert.ok(html.includes("guest-message customer")); assert.ok(html.includes("guest-message agent")); assert.ok(!html.includes("<script>"));
});
test("history timestamps and ordering are stable across server rendering",()=>{
  const html=renderToStaticMarkup(React.createElement(ChatHistory,{view})); assert.ok(html.indexOf("Customer One")<html.indexOf("Agent Mira")); assert.ok(html.includes('dateTime="2026-11-19T12:00:00.000Z"')); assert.ok(html.includes("UTC"));
});
