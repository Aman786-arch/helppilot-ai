import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

// Compiler harness only. Runtime modules themselves have no I/O capabilities.
export const runtimeFiles = ["types", "policy", "mock-provider", "machine"];
const root = resolve("artifacts/credential-init-prototype");
export async function loadPrototype() {
  mkdirSync(root, { recursive: true });
  for (const name of runtimeFiles) {
    const source = readFileSync(`scripts/credential-init-prototype/${name}.ts`, "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
    writeFileSync(resolve(root, `${name}.mjs`), compiled.replace(/(from\s*["'])(\.[^"']+)(["'])/g, "$1$2.mjs$3"));
  }
  return import(pathToFileURL(resolve(root, "machine.mjs")).href);
}
export function compiledUrl(name) { return pathToFileURL(resolve(root, `${name}.mjs`)).href; }
