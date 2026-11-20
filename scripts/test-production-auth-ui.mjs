import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const dir=resolve("artifacts/production-auth-ui");mkdirSync(dir,{recursive:true});
writeFileSync(resolve(dir,"actions.mjs"),'export const signIn=async()=>({});export const signUp=async()=>({});export const signInGoogle=async()=>({});export const verifyEmail=async()=>({});export const resendVerification=async()=>({});');
for(const file of ["auth-form","verification-form","google-auth-form"]){const code=ts.transpileModule(readFileSync("components/auth/"+file+".tsx","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;writeFileSync(resolve(dir,file+".mjs"),code.replaceAll('"next/link"','"next/link.js"').replaceAll('"@/app/auth-actions"','"./actions.mjs"').replaceAll('"@/app/google-auth-actions"','"./actions.mjs"').replaceAll('"@/app/verify-email/actions"','"./actions.mjs"'));}
const {AuthForm}=await import(pathToFileURL(resolve(dir,"auth-form.mjs")).href),{VerificationForm}=await import(pathToFileURL(resolve(dir,"verification-form.mjs")).href);
const {GoogleAuthForm}=await import(pathToFileURL(resolve(dir,"google-auth-form.mjs")).href);
test("production Google form offers verified-email registration with no password or resend fields",()=>{const html=renderToStaticMarkup(React.createElement(GoogleAuthForm));assert.match(html,/Continue with Google/);assert.match(html,/verified Google email/);assert.doesNotMatch(html,/name="(?:password|email|confirmPassword)"|\/verify-email/);assert.doesNotMatch(html,/type="submit"[^>]*disabled/);});
test("cancelled Google login shows a generic accessible error and retry action",()=>{const html=renderToStaticMarkup(React.createElement(GoogleAuthForm,{failed:true}));assert.match(html,/role="alert"/);assert.match(html,/cancelled or could not be completed/);assert.match(html,/Continue with Google/);});
test("local development form and unavailable configuration retain safe behavior",()=>{const html=renderToStaticMarkup(React.createElement(AuthForm,{registration:false,configured:false}));assert.match(html,/Local development access/);assert.match(html,/type="submit"[^>]*disabled/);assert.match(html,/href="\/sign-up"/);assert.match(html,/autoComplete="current-password"/);});
test("verification screen has no server-rendered token or automatic verification request",()=>{const html=renderToStaticMarkup(React.createElement(VerificationForm));assert.match(html,/Resend verification email/);assert.match(html,/href="\/sign-in"/);assert.doesNotMatch(html,/name="token"|token=|password/);assert.match(html,/type="email"/);});
