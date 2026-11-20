# Public interactive showcase

This guide describes the default no-auth deployment. The separately implemented
[Production auth Phase 1](production-auth-phase-1.md) remains OFF until all
reviewed hosted/provider prerequisites and explicit opt-in are configured.
That opt-in now requires the Google Web OAuth client described in the auth guide;
email/password registration is disabled in production and no Resend sender is
required for Google-only sign-in. This change does not activate or deploy auth.

Production serves the existing landing page and browser-only fictional inbox.
All landing account CTAs point to /demo/inbox. Direct /sign-in and /sign-up
visits explain that accounts are unavailable and offer the demo instead.
Local development account navigation is preserved.

The simulation uses React memory: search, filters, replies, resolve/reopen and
sample suggestions work; refresh resets changes. No real message delivery,
account creation, database or AI provider is part of this showcase.

## Build and run

Use a Node.js host supporting the locked Next.js/Prisma versions (Node 22.12+
within the Node 22 line is a compatible target). Use the lockfile, not upgrades.
Run these commands from the repository root in a clean checkout:

~~~sh
npm ci
npm run build
npm run start -- --hostname 127.0.0.1 --port 3000
~~~

Put the Node server behind the host's HTTPS reverse proxy. Managed Next.js
hosting can use npm run build and its normal Next.js runtime. If the platform
requires a listener on 0.0.0.0, configure that bind at the hosting layer. This
is a Node deployment, not a static export. Build generates the ignored Prisma
client offline and never applies migrations. Do not run demo:local.

No application secrets or database credentials are required at build or runtime.
Use production mode (next build/next start set it normally). Do not upload any
.env files or protected operational files. Leave DATABASE_URL, BETTER_AUTH_*,
HELPPILOT_AI_* and HELPPILOT_LOCAL_DEMO* unset in the hosting environment.
Do not copy local synthetic credentials or fixtures. No NEXT_PUBLIC_ secrets.

## Acceptance checkpoints

Before deployment: npm run test:landing, npm run typecheck, npm run lint,
npm run build, npm run test:browser and npm run test:guest-disabled. Run
typecheck before build, and browser/HTTP checks after build.

After a separately authorized deployment, verify / and /demo/inbox on desktop
and mobile; simulated replies reset on refresh; /sign-in and /sign-up show no
account form; /app redirects to unavailable sign-in. Authentication API routes
stay unavailable. /chat/<slug> is 404 and its operation routes remain 503 with
no cookies. Keep all 22 disabled-endpoint checks passing.

Existing production authentication and guest gates are unchanged. Enabling real
auth, messaging or AI later requires a separately reviewed implementation and
explicit operational approval; setting a local-demo flag cannot enable them
in production. No deployment is performed by these instructions.

## Local preparation verification (2026-11-20)

PASS: four landing-navigation tests, standalone TypeScript, ESLint, production
build, 78 real-browser demo checks, and all 22 production-disabled guest HTTP
checks. Build and browser/guest HTTP commands ran with database/authentication,
AI and local-demo settings overridden empty in child processes; private files
were unchanged. Separate loopback HTTP checks confirmed all four mounted auth
operations return 503 without cookies, and /app redirects to /sign-in.
The browser verified unavailable account pages contain no form.

A longer hero CTA initially failed the existing 320px width check; shortening
it to Explore demo fixed it, and the full browser suite passed on the rebuilt
production output. No CSS/layout redesign was needed. Nothing was deployed.
