# HelpPilot AI — Demo and Phase 2A backend foundation

For the current public showcase scope, deployment commands and production safety
boundaries, see [Public showcase deployment](docs/public-showcase-deployment.md).
For the new opt-in verified account/workspace implementation, see
[Production authentication Phase 1](docs/production-auth-phase-1.md).
Historical phase notes below do not enable hosted authentication or messaging.
The current production auth implementation is Google-only, with signed verified-email
checks and account linking disabled. Email/password remains local-only. Exact Google
Cloud setup and offline test results are in the production-auth guide above; no
hosted configuration or deployment is included in this implementation.

A customer support product built in the existing Next.js App Router project. The redesigned frontend and six fictional fixtures remain unchanged. Phase 2A adds an offline PostgreSQL/Prisma foundation; the interactive demo still uses React memory only and needs no database URL. CommerceHub and GateFlow are outside this work.

## Phase 2A: offline backend foundation

See [docs/backend-architecture.md](docs/backend-architecture.md) for the nine models, ER diagram, tenant constraints, server authorization policy, retention decisions, authentication plan, future API contracts, security test matrix, and migration rollout checklist.

Prisma/client/adapter are pinned to 7.10.1 and Better Auth to 1.7.25. Better Auth is installed for actual schema compatibility verification; no auth instance, login route, session, or real messaging is enabled. Server authorization fails closed until Phase 2C. Composite foreign keys prevent cross-tenant relationships. The initial migration is **unapplied** at `prisma/migrations/20261118000000_initial_foundation/migration.sql`.

```sh
npm.cmd run db:validate
npm.cmd run db:generate
npm.cmd run db:diff:offline
npm.cmd run test:backend
```

These commands use an allowlisted offline helper and a reserved nonfunctional URL. They validate/generate files, never apply SQL or contact PostgreSQL. No migration/apply/reset/push scripts exist. Generate the ignored Prisma client after installing dependencies and before standalone TypeScript verification; production builds also generate it automatically. `.env.example` contains no credentials. CLI configuration does not auto-load environment files. No database connection is needed to render the app.

## Run and verify

```sh
npm.cmd run dev
npm.cmd run db:generate
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
npm.cmd run test:browser
```

Run TypeScript verification and the production build sequentially: the build regenerates `.next/types`. Run browser verification after building. It uses installed Chrome/Edge through Node's built-in WebSocket, starts an isolated local production server, and writes screenshots and results under ignored `artifacts/`. `CHROME_PATH` can point to a different installed Chromium executable. No browser testing package is installed.

## UX changes

The original workspace simultaneously displayed navigation, a narrow conversation list, a message thread, customer details, several metadata rows, and repeated demo notices. Small text and repeated containers made every region compete. The 2,493-line shared stylesheet mixed marketing, workspace, and responsive rules.

The inbox now has one purpose: discover a conversation. A dedicated conversation page has one purpose: read and reply. Customer information lives in an explicitly requested modal drawer. There is one restrained workspace-level demo notice. Coming-soon workspace areas are labeled and have no fake links.

## Routes and state

- `/`: animated marketing page.
- `/demo/inbox`: searchable list with Open, Resolved, and All filters.
- `/demo/inbox/[id]`: focused conversation screen; supports direct URLs.
- Invalid conversation IDs return a 404 with a useful Back to Inbox link.

`DemoProvider` lives in persistent `app/demo/layout.tsx`. It owns conversations, drafts by conversation ID, query, filter, last-opened conversation, and screen-reader announcements. Next.js client-side navigation between inbox and conversation routes, including browser Back/Forward, preserves that state. Refreshing or leaving the demo layout resets it. There is no localStorage, database, messaging backend, or AI service.

Preserved functionality: six fictional conversations; customer/message search; Open/Resolved/All filters; independent drafts; editable prewritten sample suggestions; send local replies; Ctrl/Cmd+Enter; resolve/reopen; customer details; reset; focus and empty states. Reply text is limited to 5,000 characters and whitespace-only replies are disabled.

The customer drawer uses native `<dialog>` for modal focus containment, background inertness, and Escape behavior. Closing restores focus to its trigger. Secondary metadata and priority never permanently occupy the thread.

## Visual system and motion

- Navy `#102333`, primary teal `#087F75`, activity teal `#0E9F91`, mint `#B9F4E3`, coral `#FF876D`, cloud `#F7F9FC`.
- Locally bundled variable Geist and Geist Mono. Large editorial marketing headings and a restrained, readable workspace scale.
- Shared spacing, radius, border, shadow, button, field, icon, avatar, status, and focus primitives in `app/globals.css`.
- Marketing composition and animations in `app/landing.css`; workspace layouts and drawer in `app/demo/workspace.css`.
- Staggered CSS hero entrance; soft moving radial glow; floating customer/AI product illustration and context badges; subtle activity dots; button and card hover transitions.
- IntersectionObserver reveals only hide below-viewport sections after JavaScript activates them. Server-rendered content is visible without JavaScript. Reduced-motion preferences disable animations and transitions and reveal all content, including if the preference changes while viewing the page.

The landing story explains the product, illustrates a customer question → sample AI suggestion → human review, demonstrates the working inbox, identifies roadmap capabilities, explains the three-step workflow, and ends with a demo CTA. Knowledge base, collaboration, and analytics are explicitly planned; no unimplemented feature is presented as a live service.

## Verification and limits

Production build, lint, standalone TypeScript, and the browser scenario suite are run during implementation. The final response records their actual final results. Browser checks cover desktop (1440px), tablet (820px), mobile (390px), narrow mobile (320px), keyboard shortcuts, reduced motion, direct/invalid URLs, browser history, persistent route state, replies, statuses, drawers, and mobile navigation. Screenshots are local QA artifacts, not deployed pages.

Only Chromium is automated. Emulated viewport tests do not replace real-device, assistive-technology, or cross-browser testing. Suggestions and their product instructions are fictional prewritten examples. No claims of live AI generation, actual message delivery, or permanent storage are made. Authentication, payments, storage, Docker, and deployment remain out of scope.

Phase 2A adds the pinned database/auth dependencies listed in `package.json`; the framework versions remain unchanged. The updated production-only npm audit reports zero vulnerabilities. The earlier full audit on November 18, 2026 reported 14 development-tooling entries caused by [one picomatch ReDoS advisory](https://github.com/advisories/GHSA-fc5q-39xc-vjpf); that historical result is not a new full-tree audit. No force fixes or breaking upgrades were applied.

## Historical Phase 1 redesign file inventory

Updated:

- `app/globals.css`
- `app/page.tsx`
- `components/icon.tsx`
- `components/product-preview.tsx`
- `components/inbox/inbox.tsx`
- `components/inbox/conversation-list.tsx`
- `components/inbox/conversation-thread.tsx`
- `components/inbox/customer-details.tsx`
- `scripts/verify-demo.mjs`
- `README.md`

Added:

- `app/landing.css`
- `app/icon.svg`
- `app/demo/layout.tsx`
- `app/demo/workspace.css`
- `app/demo/inbox/[id]/page.tsx`
- `app/demo/inbox/not-found.tsx`
- `components/landing/landing-navigation.tsx`
- `components/landing/scroll-reveal.tsx`
- `components/inbox/demo-provider.tsx`
- `components/inbox/workspace-shell.tsx`
- `components/inbox/conversation-view.tsx`
- `components/inbox/reply-composer.tsx`
- `scripts/browser-session.mjs`

During the historical Phase 1 redesign, no package dependency versions, demo fixtures, font files, or deployment configuration were changed. The Phase 2A source inventory is in `docs/backend-architecture.md`.
