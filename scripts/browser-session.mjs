import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/** Small CDP harness using Node's WebSocket and an installed browser; no extra dependencies. */
export async function createBrowserSession(existingOrigin) {
  if (existingOrigin !== undefined && existingOrigin !== "http://127.0.0.1:3100") throw new Error("Only the fixed loopback demo may reuse a server.");
  const browserPath = process.env.CHROME_PATH || [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome", "/usr/bin/chromium",
  ].find(existsSync);
  if (!browserPath) throw new Error("Set CHROME_PATH to an installed Chromium browser.");
  const port = 30000 + process.pid % 10000;
  const origin = existingOrigin ?? `http://127.0.0.1:${port}`;
  const debugOrigin = `http://127.0.0.1:${port + 1}`;
  const output = resolve("artifacts");
  mkdirSync(output, { recursive: true });
  const server = existingOrigin ? { kill() {}, stdout: { on() {} }, stderr: { on() {} } } : spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  let serverLog = "";
  server.stdout.on("data", data => { serverLog += data; });
  server.stderr.on("data", data => { serverLog += data; });
  let browser, socket;
  const checks = [];
  const errors = [];
  const pending = new Map();
  let requestId = 0;

  async function waitFor(callback, label, timeout = existingOrigin ? 45000 : 15000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try { if (await callback()) return; } catch {}
      await delay(120);
    }
    throw new Error(`Timed out: ${label}`);
  }

  function close() {
    socket?.close();
    browser?.kill();
    server.kill();
  }

  try {
    console.log(existingOrigin ? "Using verified loopback demo…" : "Starting local production server…");
    await waitFor(async () => (await fetch(origin, { signal: AbortSignal.timeout(2500) })).ok, "server", 30000);
    browser = spawn(browserPath, ["--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-gpu",
      `--remote-debugging-port=${port + 1}`, `--user-data-dir=${resolve(".browser-profile", String(process.pid))}`, "about:blank"], {
      windowsHide: true, stdio: "ignore",
    });
    let targets;
    await waitFor(async () => {
      targets = await (await fetch(`${debugOrigin}/json`, { signal: AbortSignal.timeout(2500) })).json();
      return targets.some(target => target.type === "page");
    }, "browser", 30000);
    socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) entry?.reject(new Error(message.error.message));
        else entry?.resolve(message.result);
      }
      if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.text);
      if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
        const entry = message.params.entry;
        // The deliberately invalid conversation test is expected to return a 404.
        if (!(entry.source === "network" && entry.text.includes("404") && entry.url?.includes("NOT-A-CONVERSATION"))) errors.push(entry.text);
      }
    });
  } catch (error) { close(); throw new Error(`${error.message}\n${serverLog}`); }

  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++requestId;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 60000);
      pending.set(id, {
        resolve: result => { clearTimeout(timer); resolve(result); },
        reject: error => { clearTimeout(timer); reject(error); },
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  }
  async function check(expression, label) {
    await waitFor(() => evaluate(`Boolean(${expression})`), label);
    checks.push(label);
    console.log(`PASS ${label}`);
  }
  async function click(selector) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await delay(100);
  }
  async function input(selector, value) {
    await evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      const prototype = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, ${JSON.stringify(value)});
      element.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await delay(100);
  }
  async function navigate(path) {
    await cdp("Page.navigate", { url: origin + path });
    await waitFor(() => evaluate(`location.pathname === ${JSON.stringify(path)} && document.readyState === 'complete'`), path);
    await delay(450);
  }
  async function viewport(width, height, mobile = false) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  }
  async function screenshot(name, fullPage = false) {
    const params = { format: "png", captureBeyondViewport: fullPage };
    if (fullPage) {
      const { cssContentSize } = await cdp("Page.getLayoutMetrics");
      params.clip = { x: 0, y: 0, width: cssContentSize.width, height: cssContentSize.height, scale: 1 };
    }
    const result = await cdp("Page.captureScreenshot", params);
    writeFileSync(resolve(output, name), Buffer.from(result.data, "base64"));
  }
  async function key(key, code, windowsVirtualKeyCode, modifiers = 0) {
    for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode, modifiers });
  }
  async function finish() {
    if (errors.length) throw new Error(`Browser errors: ${errors.join("; ")}`);
    console.log(`PASS ${checks.length} checks; no unexpected browser errors.`);
    writeFileSync(resolve(output, "browser-results.json"), JSON.stringify({ checks, errors }, null, 2));
  }
  try {
    await cdp("Page.enable");
    await cdp("Runtime.enable");
    await cdp("Log.enable");
  } catch (error) { close(); throw error; }
  return { cdp, evaluate, check, click, input, navigate, viewport, screenshot, key, finish, close, origin };
}
