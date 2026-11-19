import { loadPrototype, compiledUrl } from "./load.mjs";

const { createOfflineInitializer } = await loadPrototype();
const { OPERATIONS, FAULTS, RECEIPT_FAULTS } = await import(compiledUrl("types"));
const args = process.argv.slice(2);
let input = {};
if (args.length) {
  const match = args.length === 1 && args[0].match(/^--fault=([a-z_]+):([a-z_]+)$/);
  input = match && OPERATIONS.includes(match[1]) && [...FAULTS, ...RECEIPT_FAULTS].includes(match[2]) ? { faults: { [match[1]]: match[2] } } : { rejectedArguments: true };
}
const machine = createOfflineInitializer(input), states = [machine.snapshot()];
for (let i = 0; i < 8 && !["failed", "activated"].includes(machine.snapshot().state); i++) states.push(machine.advance());
console.log(JSON.stringify({ notice: "OFFLINE MOCK ONLY: no credentials, SQL or live activation; provider workflow is not approved.", states }, null, 2));
if (machine.snapshot().state !== "activated") process.exitCode = 1;
