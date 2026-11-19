import { createBrowserSession } from "./browser-session.mjs";

// Anonymous browser checks only. Production auth is intentionally gated, so no
// test account, session or workspace can be inserted by this script.
const browser = await createBrowserSession();
const { navigate, check, viewport, input, click, key, screenshot, cdp, origin } = browser;
try {
  await viewport(1440, 1000);
  await navigate("/sign-up");
  await check("document.querySelector('h1').textContent.includes('Make room')", "registration page renders");
  await check("document.querySelector('.account-switch a').getAttribute('href') === '/sign-in'", "signup links to signin");
  await check("document.querySelector('button[type=submit]').disabled", "production registration is gated pending launch requirements");
  await check("document.querySelector('#password').minLength === 12 && document.querySelector('#confirmPassword')", "registration includes confirmation and password constraints");
  await input("#email", "invalid");
  await check("!document.querySelector('#email').validity.valid", "invalid email is rejected by the form");
  // The shared click helper calls HTMLElement.click(), which does not focus inputs.
  // Establish real focus before checking native keyboard navigation.
  await browser.evaluate("document.querySelector('#password').focus()"); await key("Tab", "Tab", 9);
  await check("document.activeElement.getAttribute('aria-label') === 'Show password'", "visibility control is keyboard reachable");
  await click('[aria-label="Show password"]');
  await check("document.querySelector('#password').type === 'text' && document.querySelector('#confirmPassword').type === 'text'", "password visibility toggle works");
  await screenshot("auth-sign-up-desktop.png");
  await viewport(390, 844, true);
  await check("document.documentElement.scrollWidth <= innerWidth", "registration fits mobile viewport");
  await screenshot("auth-sign-up-mobile.png");
  await navigate("/sign-in");
  await check("document.querySelector('h1').textContent.includes('Welcome back')", "sign-in page renders");
  await check("document.querySelector('.account-switch a').getAttribute('href') === '/sign-up'", "signin links to signup");
  await check("document.querySelector('#password').autocomplete === 'current-password'", "sign-in supports password managers");
  await check("document.documentElement.scrollWidth <= innerWidth", "sign-in fits mobile viewport");
  await cdp("Page.navigate", { url: origin + "/app" });
  await new Promise(resolve => setTimeout(resolve, 1500));
  await check("location.pathname === '/sign-in'", "anonymous app access redirects to sign-in");
  await cdp("Page.navigate", { url: origin + "/app/onboarding" });
  await new Promise(resolve => setTimeout(resolve, 1500));
  await check("location.pathname === '/sign-in'", "anonymous onboarding access redirects to sign-in");
  for (const path of ["/app/inbox", "/app/inbox/new", "/app/inbox/11111111-1111-4111-8111-111111111111"]) {
    await cdp("Page.navigate", { url: origin + path });
    await new Promise(resolve => setTimeout(resolve, 1500));
    await check("location.pathname === '/sign-in'", `anonymous ${path} access redirects to sign-in`);
  }
  await browser.finish();
} finally { browser.close(); }
