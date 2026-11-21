# HelpPilot AI

### AI-Powered Customer Support Workspace

A full-stack customer support application that combines a shared agent inbox, two-way customer messaging, multi-tenant workspaces, and AI-assisted reply drafting.

Built with **Next.js, TypeScript, PostgreSQL, Prisma, Better Auth, Upstash Redis, and Google Gemini**.

**[Live Application](https://helppilot-ai-showcase.vercel.app)** · **[Interactive Demo](https://helppilot-ai-showcase.vercel.app/demo/inbox)**

---

## Overview

HelpPilot AI explores how modern customer support teams can manage customer conversations and use generative AI without removing human control from the reply process.

Customers can submit messages through a workspace-specific chat interface. Authenticated agents can review conversations, manage their status, reply to customers, and request AI-generated suggestions.

AI suggestions are editable drafts, not automatically delivered messages. An agent must explicitly choose to use a suggestion and send the final reply.

The project includes both a fictional interactive demo and an authenticated, database-backed application.

## Features

### Customer Support Inbox

- View and manage customer conversations within a workspace.
- Read conversation history and customer information.
- Create conversations and manage customer records.
- Send agent replies and update conversation status.
- Access conversations through workspace-scoped authorization.

### Two-Way Customer Messaging

- Customer-facing chat interface with conversation history.
- Customer messages persist in PostgreSQL.
- Authenticated agents can read and respond.
- Customers can retrieve agent replies through the existing chat session.
- Credential, origin and workspace-boundary checks protect customer messaging.

### Gemini AI Reply Assistant

- Generate contextual reply suggestions from recent conversation messages.
- Review and edit generated drafts before sending.
- Preserve human approval over final messages.
- Apply bounded context, output validation and request timeouts.
- Revalidate access and conversation context after generation.
- Apply production usage limits using Upstash Redis.

Production AI suggestions are currently restricted to the designated acceptance-test workspace.

### Authentication and Workspaces

- Google OAuth for production authentication.
- Verified-email checks.
- Workspace-specific customer and conversation access.
- Server-side authorization and membership checks.
- Database-backed application state.

### Interactive Demo

A separate demo environment provides an accessible overview of the product without requiring access to a live workspace.

- Fictional support conversations.
- Search and status filters.
- Editable sample replies.
- Responsive inbox and conversation views.
- Keyboard and reduced-motion support.

The `/demo` experience uses local React state and prewritten sample suggestions. It does not generate live AI responses or persist demo messages to the production database.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js App Router, React, TypeScript |
| Styling | CSS, Geist typography |
| Backend | Next.js Server Actions and server-side services |
| Database | PostgreSQL hosted on Neon |
| ORM | Prisma 7 |
| Authentication | Better Auth with Google OAuth |
| AI | Google Gemini API |
| Rate limiting | Upstash Redis |
| Deployment | Vercel |
| Testing | Node.js tests, TypeScript, ESLint and browser verification |

## Architecture

```text
                  Customer Browser
                         |
                         v
                Customer Chat Routes
                         |
                         v
                  Support Services
                         |
                         v
                  Neon PostgreSQL
                      (Prisma)


                   Agent Browser
                         |
                         v
                  Next.js App Router
                         |
                  Better Auth
                         |
                 Workspace Authorization
                         |
                  Agent Inbox / Actions
                    /           \
                   v             v
             Support Services   Reply Assistant
                   |             /          \
                   v            v            v
             Neon PostgreSQL  Upstash Redis  Gemini API
```

### AI Reply Workflow

1. An authenticated agent opens an eligible conversation.
2. The agent requests an AI reply suggestion.
3. The server verifies permissions and usage limits.
4. Bounded conversation context is sent to Gemini.
5. The generated suggestion is validated.
6. Session, access and conversation context are rechecked.
7. The agent reviews or edits the draft.
8. The agent explicitly sends the reply.

Generating an AI suggestion does not send a customer message.

## Getting Started

### Prerequisites

- Node.js and npm
- A PostgreSQL database for backend development
- Required application environment variables
- Google OAuth credentials for the authenticated flow
- Gemini API credentials for AI-assisted suggestions
- Upstash Redis configuration for production AI admission

### Installation

```bash
git clone <your-repository-url>
cd helppilot-ai
npm install
```

Copy `.env.example` to `.env.local` and configure the services needed for your intended development workflow.

Do not commit API keys, authentication secrets, database credentials or other private environment values.

### Generate Prisma Client

```bash
npm run db:generate
```

### Start Development Server

```bash
npm run dev
```

Open:

`http://localhost:3000`

The interactive demo can be explored separately at `/demo/inbox`.

Database provisioning and authentication configuration must be completed before testing the authenticated application. See the documentation in `docs/` for setup requirements and environment-specific restrictions.

## Verification

The project includes checks for application logic, authorization, AI behavior and the user interface.

Common verification commands:

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run test:backend
npm run test:browser
```

Some tests require generated Prisma artifacts or additional local setup. See the corresponding scripts and documentation.

Production AI readiness testing has covered provider configuration, workspace restrictions, access validation, rate limits, response handling and draft-only behavior.

The Gemini integration has also completed a successful local API smoke test and an authenticated production draft-generation test.

## Security and Design Decisions

**Tenant isolation:** Workspace-scoped service access and relational constraints help prevent cross-workspace data access.

**Server-side authorization:** Authentication and membership checks are performed on the server, rather than trusting client-side UI state.

**Human-controlled AI:** Gemini generates suggestions only. Agents review and explicitly send messages.

**Usage controls:** Production AI requests use Upstash-backed admission limits and fail closed when usage admission cannot be confirmed.

**Limited AI context:** Only bounded conversation context is provided to the model.

**Secret handling:** API credentials remain server-side and are not exposed through public environment variables.

**Controlled deployment:** Production AI is opt-in and currently scoped to an acceptance-test workspace.

These protections reduce risk but do not constitute a claim of a completed independent security audit.

## Current Limitations

- AI suggestions in production are restricted to the acceptance-test workspace.
- Email notifications are not integrated.
- AI-generated replies require explicit agent approval.
- The public interactive demo uses fictional data and client-side state.
- Browser automation primarily targets Chromium; real-device and cross-browser coverage remains limited.
- Knowledge base, advanced analytics and broader team workflows are future enhancements.

## Screenshots

Add approved screenshots of the following interfaces:

- Landing page
- Authenticated agent inbox
- Customer chat interface
- Gemini AI draft suggestion

Use synthetic customer information and redact personal data, session credentials and API keys.

## Documentation

Detailed implementation and historical development notes are maintained separately:

- [Backend architecture](docs/backend-architecture.md)
- [Public showcase deployment](docs/public-showcase-deployment.md)
- [Production authentication](docs/production-auth-phase-1.md)
- [Production AI suggestions](docs/production-ai-suggestions.md)

Historical documentation may describe earlier offline or demo-only phases. Those limitations should not be interpreted as the current scope of the deployed application.

## Project Status

**Core MVP deployed and verified.**

The production application supports authenticated workspace access, persistent customer messaging, agent replies and controlled Gemini-assisted draft generation.

The next phase focuses on documentation, portfolio presentation, broader testing and future product enhancements.

---

Built as a full-stack engineering and AI integration portfolio project.