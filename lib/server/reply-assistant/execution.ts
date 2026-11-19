import "server-only";
import { randomUUID } from "node:crypto";
export class SuggestionDeadlineError extends Error { constructor() { super("SUGGESTION_DEADLINE"); } }
export function suggestionExecution(duration = 20000) {
  const started = Date.now(), expires = started + duration, controller = new AbortController(), correlation = randomUUID();
  let timer: ReturnType<typeof setTimeout>;
  const expired = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new SuggestionDeadlineError()); }, duration); });
  // A deadline can expire between awaited operations; always handle its rejection.
  void expired.catch(() => {});
  function check() { if (controller.signal.aborted || Date.now() >= expires) { controller.abort(); throw new SuggestionDeadlineError(); } }
  return {
    signal: controller.signal, check,
    async run<T>(work: () => Promise<T>): Promise<T> { check(); const value = await Promise.race([Promise.resolve().then(() => { check(); return work(); }), expired]); check(); return value; },
    mark(stage: "ACTION_ENTRY" | "PROVIDER_START" | "PROVIDER_COMPLETION" | "ACTION_COMPLETION", outcome: "STARTED" | "SUCCEEDED" | "FAILED" | "TIMED_OUT", category: "NONE" | "TIMEOUT" | "REJECTED" = "NONE") {
      const elapsed = Date.now() - started;
      console.info("AI_REPLY_STAGE", { correlation, stage, outcome, elapsed: elapsed < 1000 ? "LT_1S" : elapsed < 5000 ? "LT_5S" : elapsed < 12000 ? "LT_12S" : elapsed < 20000 ? "LT_20S" : "GE_20S", category });
    },
    close() { clearTimeout(timer); controller.abort(); },
  };
}
export type SuggestionExecution = ReturnType<typeof suggestionExecution>;
