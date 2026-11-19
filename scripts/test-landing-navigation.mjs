import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Render the actual navigation with a public boolean, not a fabricated auth session.
for (const file of ["lib/landing-links.ts", "components/brand.tsx", "components/icon.tsx", "components/landing/landing-navigation.tsx"]) {
  const destination = resolve("artifacts/landing-tests", file.replace(/\.tsx?$/, ".mjs"));
  mkdirSync(dirname(destination), { recursive: true });
  const output = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  writeFileSync(destination, output.replace(/(from\s*["'])(\.[^"']+)(["'])/g, "$1$2.mjs$3").replaceAll('from "next/link"', 'from "next/link.js"'));
}
const { LandingNavigation } = await import(pathToFileURL(resolve("artifacts/landing-tests/components/landing/landing-navigation.mjs")).href);
const { landingLinks } = await import(pathToFileURL(resolve("artifacts/landing-tests/lib/landing-links.mjs")).href);

for (const authenticated of [false, true]) test(`${authenticated ? "signed-in" : "anonymous"} desktop/mobile navigation and primary CTA destinations`, () => {
  const html = renderToStaticMarkup(React.createElement(LandingNavigation, { authenticated }));
  const desktop = html.match(/<div class="navigation-actions">([\s\S]*?)<button/)[1];
  const mobile = html.match(/<nav id="mobile-navigation"[\s\S]*?<\/nav>/)[0];
  for (const markup of [desktop, mobile]) {
    if (authenticated) {
      assert.match(markup, /href="\/app"[^>]*>Dashboard/);
      assert.doesNotMatch(markup, /href="\/sign-(?:in|up)"/);
    } else {
      assert.match(markup, /href="\/sign-in"[^>]*>Sign in/);
      assert.match(markup, /href="\/sign-up"[^>]*>Get started/);
      assert.doesNotMatch(markup, /href="\/app"/);
    }
  }
  const links = landingLinks(authenticated);
  assert.equal(links.primaryHref, authenticated ? "/app" : "/sign-up");
  assert.equal(links.primaryLabel, authenticated ? "Open dashboard" : "Get started free");
  assert.match(html, /aria-expanded="false"/);
  assert.match(mobile, /hidden=""/);
});

for (const authenticated of [false, true]) test(`production showcase overrides account links for authenticated=${authenticated}`, () => {
  const links = landingLinks(authenticated, true);
  assert.equal(links.primaryHref, "/demo/inbox");
  const html = renderToStaticMarkup(React.createElement(LandingNavigation, { authenticated, showcase: true }));
  assert.doesNotMatch(html, /href="\/sign-(?:in|up)"|href="\/app"/);
  assert.equal((html.match(/href="\/demo\/inbox"/g) ?? []).length, 2);
});
