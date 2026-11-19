import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const dir=resolve("artifacts/production-auth-ui");mkdirSync(dir,{recursive:true});
writeFileSync(resolve(dir,"actions.mjs"),'export const signIn=async()=>({});export const signUp=async()=>({});export const verifyEmail=async()=>({});export const resendVerification=async()=>({});');
for(const file of ["auth-form","verification-form"]){const code=ts.transpileModule(readFileSync("components/auth/"+file+".tsx","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;writeFileSync(resolve(dir,file+".mjs"),code.replaceAll('"next/link"','"next/link.js"').replaceAll('"@/app/auth-actions"','"./actions.mjs"').replaceAll('"@/app/verify-email/actions"','"./actions.mjs"'));}
const {AuthForm}=await import(pathToFileURL(resolve(dir,"auth-form.mjs")).href),{VerificationForm}=await import(pathToFileURL(resolve(dir,"verification-form.mjs")).href);
test("production registration discloses verified email and preserves signin/resend access",()=>{const html=renderToStaticMarkup(React.createElement(AuthForm,{registration:true,configured:true,verificationRequired:true}));assert.match(html,/Verify your email before signing in/);assert.doesNotMatch(html,/email addresses remain unverified/);assert.match(html,/href="\/verify-email"/);assert.match(html,/href="\/sign-in"/);assert.match(html,/name="confirmPassword"/);assert.doesNotMatch(html,/type="submit"[^>]*disabled/);});
test("local development form and unavailable configuration retain safe behavior",()=>{const html=renderToStaticMarkup(React.createElement(AuthForm,{registration:false,configured:false}));assert.match(html,/Local development access/);assert.match(html,/type="submit"[^>]*disabled/);assert.match(html,/href="\/sign-up"/);assert.match(html,/autoComplete="current-password"/);});
test("verification screen has no server-rendered token or automatic verification request",()=>{const html=renderToStaticMarkup(React.createElement(VerificationForm));assert.match(html,/Resend verification email/);assert.match(html,/href="\/sign-in"/);assert.doesNotMatch(html,/name="token"|token=|password/);assert.match(html,/type="email"/);});
