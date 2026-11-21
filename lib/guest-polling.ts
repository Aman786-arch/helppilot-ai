type PollingEnvironment = {
  visible: () => boolean;
  subscribe: (listener: () => void) => () => void;
  setTimer: (callback: () => void, delay: number) => number;
  clearTimer: (timer: number) => void;
};

/** One request/timer at a time; hidden tabs schedule nothing. No immediate retries. */
export function startGuestPolling(
  load: (signal: AbortSignal) => Promise<void>,
  paused: () => void,
  terminal: (error: unknown) => boolean,
  environment: PollingEnvironment = {
    visible: () => document.visibilityState === "visible",
    subscribe: listener => { document.addEventListener("visibilitychange", listener); return () => document.removeEventListener("visibilitychange", listener); },
    setTimer: (callback, delay) => window.setTimeout(callback, delay),
    clearTimer: timer => window.clearTimeout(timer),
  },
) {
  const controller = new AbortController();
  let disposed = false, running = false, stopped = false, failures = 0;
  let timer: number | undefined;
  function clear() { if (timer !== undefined) { environment.clearTimer(timer); timer = undefined; } }
  function schedule() {
    clear();
    if (!disposed && !stopped && environment.visible()) timer = environment.setTimer(() => { timer = undefined; void tick(); }, Math.min(30_000 * 2 ** failures, 120_000));
  }
  async function tick() {
    if (disposed || stopped || running || !environment.visible()) return;
    running = true;
    try { await load(controller.signal); if (!disposed) failures = 0; }
    catch (error) {
      if (!disposed && !controller.signal.aborted) {
        failures++;
        if (terminal(error) || failures >= 3) { stopped = true; paused(); }
      }
    } finally { running = false; schedule(); }
  }
  const unsubscribe = environment.subscribe(() => {
    clear();
    if (environment.visible() && !running) void tick();
  });
  schedule();
  return () => { disposed = true; clear(); controller.abort(); unsubscribe(); };
}
