# AutoWiki

> Every repo has a story. Get the whole picture.

**Live Demo:** [frontend-gold-omega-vsd3v6j8pa.vercel.app](https://frontend-gold-omega-vsd3v6j8pa.vercel.app)

AutoWiki is a full-stack GitHub repository intelligence platform that indexes **public** repositories into vector search, generates structured multi-page Markdown documentation, and provides repository-aware RAG Q&A with cited source file paths.

---

## Screenshots

![AutoWiki Landing Page](./assets/screenshots/landing-page.png)

---

## Problem Statement & Why It Matters

Onboarding onto an unfamiliar codebase requires tracing entry points, API routes, background jobs, and database schemas across dozens of files. Static READMEs drift quickly as code changes, and generic LLM chats hallucinate file paths when they lack repository-grounded context.

AutoWiki solves this by building a durable, repeatable pipeline that fetches a repository's actual source files, indexes 768-dimensional code embeddings into isolated Pinecone namespaces, generates structured Markdown documentation, and answers questions with verified retrieved file path citations.

---

## Key Engineering Decisions

| Decision | Choice | Rationale (Grounded in Code) |
| :--- | :--- | :--- |
| **Background orchestration** | Inngest 4 (4-checkpoint workflow) | Decouples slow GitHub fetches, embedding batches, and wiki generation from HTTP requests while providing step-level retries and `RetryInfo` backoff for Gemini rate limits. |
| **Relational + Vector split** | PostgreSQL (Prisma 7) + Pinecone | PostgreSQL handles relational auth, sessions, repositories, wiki pages, chats, and webhook replay protection; Pinecone isolates 768-dim code vectors per repository namespace. |
| **Token security** | AES-256-GCM + HTTP-only hashed cookies | GitHub OAuth access tokens are encrypted at rest server-side and never exposed to the browser; sessions use HTTP-only cookies validated via SHA-256 hash lookup. |
| **Webhook safety** | Raw-body HMAC-SHA256 + `WebhookDelivery` table | Verifies `x-hub-signature-256` against exact raw bytes and enforces durable replay protection with stale-lease recovery in PostgreSQL. |
| **Prompt-injection boundaries** | Delimited untrusted-data blocks | Isolates repository trees, code chunks, and user questions in `src/lib/rag.js` to reduce prompt injection risk during wiki generation and RAG chat. |

---

## Key Features

- **GitHub OAuth Authentication** — Secure sign-in via GitHub OAuth (`public_repo`, `read:user`, `user:email`), HTTP-only hashed session cookies, and AES-256-GCM encrypted GitHub access tokens stored server-side.
- **Repository Discovery & Dashboard** — Browse and filter your public GitHub repositories, detect already-connected repositories, queue asynchronous indexing, and track live `PENDING` -> `INDEXING` -> `READY` / `FAILED` progress.
- **Resilient Indexing Pipeline** — Event-driven background indexing orchestrated with Inngest checkpoints, conservative batched embeddings (`gemini-embedding-001`, 768 dimensions), strict pre-upsert vector validation, safe Pinecone namespace replacement, and `RetryInfo` rate-limit handling.
- **Multi-Page AI Wiki** — Generates 4 documentation pages (`Overview`, `Architecture & Core Modules`, `API Routes & Workflows`, `Setup & Configuration`) rendered with GitHub-Flavored Markdown, heading anchor navigation, dynamic `"On this page"` table of contents, search filtering, and Markdown copy/download.
- **Ask Repository (RAG Chat)** — Persistent conversation history scoped per repository and user, semantic retrieval (`k: 8`) from Pinecone namespaces, Markdown answers, real retrieved source path citations, and conversation deletion.

---

## Implementation Status (Functional vs Deferred)

AutoWiki strictly separates live backend-backed functionality from UI sections awaiting additional backend APIs:

| Area | Status | What Works Today |
| :--- | :--- | :--- |
| Landing & Auth (`/`) | **Functional** | GitHub OAuth login, session persistence (`/api/auth/me`), logout, redirect handling |
| Dashboard (`/dashboard`) | **Functional** | Live repo list, GitHub discovery modal, duplicate check, queue & poll indexing, retry failed |
| Repository Overview (`/repos/:repoId`) | **Functional** | Live status, branch, commit SHA, file/chunk counts, timestamps, wiki/chat counts, re-index |
| Wiki Documentation (`/repos/:repoId/wiki`) | **Functional (Read-Only)** | Multi-page GFM Markdown reader, TOC, URL page selection, copy/download `.md` |
| Ask Repository (`/repos/:repoId/ask`) | **Functional** | Create/load/delete conversations, synchronous RAG Q&A, real file path citations |
| Indexed Files (`/repos/:repoId/files`) | **Metrics Only / Deferred** | Displays aggregate `fileCount` & `chunkCount`; per-file tree & filters disabled (no backend file-list API) |
| Index History (`/repos/:repoId/history`) | **Snapshot Only / Deferred** | Shows latest sync state, error details, and `Sync now`; historical run logs & pagination disabled |
| Repository Settings (`/repos/:repoId/settings`) | **Read-Only + Rebuild** | Displays identity/metrics, copies `/api/webhooks/github`, triggers `Rebuild index`; editing/disconnect disabled |

---

## Architecture Overview

AutoWiki consists of three local runtime processes backed by PostgreSQL, Pinecone, and Google Gemini:

1. **React + Vite Frontend (`frontend/`, port `5173`)** — SPA built with React 19, Tailwind CSS v3, and React Router v7. Proxies `/api/*` requests to Express with HTTP-only session cookies.
2. **Express 5 API Server (`src/`, port `3000`)** — Handles GitHub OAuth, session validation, Octokit calls, synchronous RAG chat queries, GitHub push webhook verification, and dispatches background jobs to Inngest.
3. **Inngest Background Worker (`src/inngest/`, Dev UI port `8288`)** — Runs the durable `indexRepo` workflow across 4 independent checkpoints (`mark-repository-indexing`, `scan-and-embed-repository`, `generate-and-save-wiki`, `mark-repository-ready`).

### System Architecture Diagram

```mermaid
flowchart LR
  User["Browser (React + Vite :5173)"] -->|"/api/* proxy + cookie"| API["Express 5 API (:3000)"]
  API -->|"Auth, Repos, Wiki, Chats"| PG[("PostgreSQL (Prisma 7)")]
  API -->|"OAuth & Git Tree/Blobs"| GH["GitHub API"]
  API -->|"repo/index.requested"| Inngest["Inngest Worker (:8288)"]
  Inngest -->|"Step 1-4 State"| PG
  Inngest -->|"Fetch up to 120 files"| GH
  Inngest -->|"Batched 768-dim Embeddings + Wiki LLM"| Gemini["Google Gemini API"]
  Inngest -->|"Validated Vector Upsert"| Pinecone[("Pinecone Index (768-dim)")]
  API -->|"Query Vector + RAG Chat"| Gemini
  API -->|"Top-K Similarity Search"| Pinecone
```

### Indexing Checkpoint Pipeline (`indexRepo`)

```mermaid
flowchart TD
  Trigger["POST /api/repos/index or GitHub Push Webhook"] --> S1["Checkpoint 1: mark-repository-indexing"]
  S1 --> S2["Checkpoint 2: scan-and-embed-repository"]
  S2 -->|"0 eligible files"| Fail["NonRetriableError -> FAILED (Pinecone untouched)"]
  S2 -->|"Rate limit / RetryInfo"| Retry["RetryAfterError / Inngest backoff"]
  S2 -->|"Validated 768-dim vectors -> clearNamespace + addVectors"| S3["Checkpoint 3: generate-and-save-wiki"]
  S3 -->|"4 WikiPages saved cleanly"| S4["Checkpoint 4: mark-repository-ready (status: READY)"]
```

---

## Technology Stack

- **Backend:** Node.js (ESM), Express `5.3.0`, Prisma `7.10.1` (`@prisma/adapter-pg`, `pg`), Inngest `4.27.0`, Octokit `5.0.7`, Helmet, `express-rate-limit`, cookie-parser, cors, dotenv
- **AI & Vector Search:** LangChain (`@langchain/core`, `@langchain/google-genai`, `@langchain/pinecone`, `@langchain/textsplitters`), `@pinecone-database/pinecone`, Google Gemini (`gemini-embedding-001`, `gemini-3.5-flash-lite`)
- **Frontend:** React `19.1.0`, Vite `6.3.5`, Tailwind CSS `3.4.17` (`@tailwindcss/forms`), React Router DOM `7.6.0`, `react-markdown`, `remark-gfm`, `lucide-react`
- **Testing:** Built-in Node.js test runner (`node --test`) with mocked AI, Pinecone, Prisma, and Inngest harnesses

---

## Project Directory Structure

```text
autowiki/
├── .env.example                 # Documented environment variable template
├── package.json                 # Root backend & DX scripts
├── prisma7.config.ts            # Prisma 7 CLI configuration (schema + DATABASE_URL)
├── prisma/
│   ├── schema.prisma            # User, Session, Repository, WikiPage, ChatSession, ChatMessage, WebhookDelivery
│   └── migrations/              # PostgreSQL migration history
├── src/
│   ├── app.js                   # Express app factory (Helmet, strict CORS, body limits, routes, errors)
│   ├── index.js                 # Express entrypoint & server startup
│   ├── inngest/
│   │   ├── client.js            # Inngest client initialization
│   │   ├── events.js            # Event names (repo/index.requested)
│   │   ├── index.js             # Exported Inngest functions list ([indexRepo])
│   │   └── functions/
│   │       └── indexRepo.js     # 4-checkpoint repository indexing workflow
│   ├── lib/
│   │   ├── ai.js                # StrictGoogleGenerativeAIEmbeddings, Gemini chat & Pinecone clients
│   │   ├── crypto.js            # AES-256-GCM encryption, SHA-256 hashing, timing-safe comparison
│   │   ├── embeddings.js        # Batching, 768-dim validation, RetryInfo parsing, safe replace
│   │   ├── github.js            # Octokit OAuthApp, profile fetch, public repo listing
│   │   ├── prisma.js            # Singleton PrismaClient + @prisma/adapter-pg
│   │   ├── rag.js               # Prompt-hardened 4-page wiki generator & RAG Q&A chain
│   │   ├── rateLimit.js         # User-keyed & IP-keyed express-rate-limit policies
│   │   ├── scanner.js           # GitHub tree/blob scanner & language-aware text splitter
│   │   └── security.js          # Helmet CSP, strict CORS, body limits, logout Origin & error sanitization
│   ├── middleware/
│   │   └── auth.js              # HTTP-only session cookie validation (requireAuth)
│   └── routes/
│       ├── auth.js              # /api/auth/* (OAuth, session check, Origin-validated logout)
│       ├── github.js            # /api/github/*
│       ├── repos.js             # /api/repos/*
│       └── webhooks.js          # /api/webhooks/github (HMAC + PostgreSQL replay protection)
├── test/
│   ├── embeddings.test.js       # Embedding validation, RetryInfo, 403/429 & Pinecone clear tests
│   ├── indexRepo.test.js        # Inngest checkpoint, empty-scan & failure orchestration tests
│   ├── security.test.js         # Error sanitization, Inngest config, chat/URL validation & index race tests
│   ├── phase34c.test.js         # Rate-limit, prompt-injection delimiter & webhook header checks
│   ├── phase34c1.test.js        # Durable WebhookDelivery lease/replay, redirect & logout Origin tests
│   └── phase34d.test.js         # Helmet headers, CORS, body limits, helloWorld removal & HTTP webhook tests
└── frontend/
    ├── package.json             # Vite + React dependencies
    ├── vite.config.js           # Port 5173 + /api -> http://localhost:3000 proxy
    ├── tailwind.config.js       # AutoWiki colors, typography, spacing & shadow tokens
    └── src/
        ├── App.jsx              # Route definitions & ProtectedRoute guards
        ├── context/             # AuthContext session management
        ├── hooks/               # useRepositoryDetail shared fetch/polling hook
        ├── services/            # api.js centralized HTTP client
        ├── utils/               # authRedirect.js, date.js & markdownToc.js
        ├── components/          # layout/ (AppShell, nav), dashboard/, auth/, ui/
        └── pages/               # Landing, Dashboard, Workspace, Wiki, Ask, Files, History, Settings
```

---

## Prerequisites

- **Node.js** v20+ (developed/verified on Node v25.9.0) and **npm**
- **PostgreSQL** database (local or hosted, e.g., Prisma Postgres)
- **GitHub OAuth App**
- **Google Gemini API Key**
- **Pinecone Account & Index**

---

## External Service Setup

### 1. GitHub OAuth App Setup
1. Open GitHub -> **Settings** -> **Developer settings** -> **OAuth Apps** -> **New OAuth App**.
2. Set **Homepage URL** to `http://localhost:5173`.
3. Set **Authorization callback URL** to `http://localhost:3000/api/auth/github/callback`.
4. Copy the **Client ID** and generate a **Client Secret** for `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

### 2. PostgreSQL Setup
Provision a PostgreSQL database and copy its connection string into `DATABASE_URL` in `.env` (for example, `postgresql://user:password@localhost:5432/autowiki?schema=public`).

### 3. Gemini API Configuration
Generate an API key from Google AI Studio and set `GOOGLE_API_KEY` in `.env`. By default AutoWiki uses:
- Chat / Wiki Generation: `gemini-3.5-flash-lite` (`GEMINI_CHAT_MODEL`)
- Embeddings: `gemini-embedding-001` (`GEMINI_EMBEDDING_MODEL`)

### 4. Pinecone Index Setup (768-Dimensional Requirement)
Create a Pinecone index matching `PINECONE_INDEX` (default `autowiki`) with:
- **Dimensions:** `768` (**Required** — AutoWiki sets `PINECONE_EMBEDDING_DIMENSIONS=768` and strictly validates that every embedding vector contains exactly 768 finite numbers before upsert)
- **Metric:** `cosine`

---

## Environment Variables Reference

Copy `.env.example` to `.env` in the repository root and configure the values below (never commit `.env`).

| Variable | Category | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | Optional | `3000` | Express server port |
| `NODE_ENV` | Production / Optional | `development` | Enables `Secure` cookies, strict `FRONTEND_URL`, strict Inngest keys & CSP HTTPS upgrade |
| `FRONTEND_URL` | **Required in Prod** / Optional locally | `http://localhost:5173` (dev only) | Validated absolute HTTP/HTTPS origin for CORS, logout `Origin` check & OAuth redirect |
| `DATABASE_URL` | **Required** | — | PostgreSQL connection URI (`prisma7.config.ts`) |
| `GITHUB_CLIENT_ID` | **Required** | — | GitHub OAuth App Client ID |
| `GITHUB_CLIENT_SECRET` | **Required** | — | GitHub OAuth App Client Secret |
| `GITHUB_CALLBACK_URL` | Optional | Request host + `/api/auth/github/callback` | Explicit OAuth callback URL |
| `TOKEN_ENCRYPTION_KEY` | **Required** | — | 64-hex / 32-byte base64 key or passphrase for AES-256-GCM GitHub token encryption |
| `GOOGLE_API_KEY` | **Required** | — | Google Gemini API key |
| `GEMINI_API_KEY` | Optional fallback | — | Fallback key read if `GOOGLE_API_KEY` is unset |
| `GEMINI_CHAT_MODEL` | Optional | `gemini-3.5-flash-lite` | Gemini model used for wiki generation & chat |
| `GEMINI_EMBEDDING_MODEL` | Optional | `gemini-embedding-001` | Gemini embedding model |
| `PINECONE_API_KEY` | **Required** | — | Pinecone API key |
| `PINECONE_INDEX` | **Required** | `autowiki` | Target Pinecone index name |
| `PINECONE_EMBEDDING_DIMENSIONS` | **Required (for 768)** | `768` | Output dimensionality passed to Gemini embeddings |
| `EMBEDDING_BATCH_SIZE` | Optional | `20` | Chunks per embedding request (`1..50`) |
| `EMBEDDING_CONCURRENCY` | Optional | `1` | Max concurrent embedding batch workers (`1..3`) |
| `GITHUB_WEBHOOK_SECRET` | Optional | — | HMAC-SHA256 secret for `POST /api/webhooks/github` |
| `GITHUB_WEBHOOK_PROCESSING_LEASE_MS` | Optional | `300000` (5 min) | Processing lease duration before abandoned `WebhookDelivery` recovery |
| `GITHUB_WEBHOOK_REPLAY_TTL_MS` | Optional | `604800000` (7 days) | Retention TTL (`expiresAt`) for `WebhookDelivery` replay records |
| `JSON_BODY_LIMIT` | Optional | `100kb` | Maximum JSON request body size accepted by Express (`express.json`) |
| `WEBHOOK_BODY_LIMIT` | Optional | `1mb` | Maximum raw request body size for `POST /api/webhooks/github` |
| `RATE_LIMIT_CHAT_WINDOW_MS` / `_MAX` | Optional | `60000` / `20` | Per-user sliding window & request cap for `POST /api/repos/:id/chat` |
| `RATE_LIMIT_INDEX_WINDOW_MS` / `_MAX` | Optional | `900000` / `10` | Per-user window & request cap for `POST /api/repos/index` |
| `RATE_LIMIT_GITHUB_WINDOW_MS` / `_MAX` | Optional | `60000` / `60` | Per-user window & request cap for `GET /api/github/repos` |
| `RATE_LIMIT_AUTH_WINDOW_MS` / `_MAX` | Optional | `900000` / `30` | Per-IP window & request cap for OAuth init/callback and logout |
| `RATE_LIMIT_WEBHOOK_WINDOW_MS` / `_MAX` | Optional | `60000` / `120` | Per-IP window & request cap for `POST /api/webhooks/github` |
| `INNGEST_DEV` | Local Dev Only | `1` | Enables local Inngest Dev Server mode |
| `INNGEST_SIGNING_KEY` | Production Only | — | Inngest Cloud webhook signing key |
| `INNGEST_EVENT_KEY` | Production Only | — | Inngest Cloud event key |
| `VITE_API_BASE_URL` | Optional (Frontend) | `/api` | Override API base URL when frontend & backend are on separate origins |

Generate a secure `TOKEN_ENCRYPTION_KEY`:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Installation & Database Setup

Install root backend dependencies and frontend dependencies:

```powershell
npm install
npm run frontend:install
```

Generate the Prisma client and apply all database migrations (automatically reads `prisma7.config.ts`):

```powershell
npm run db:generate
npm run db:migrate
```

---

## Local Development (3-Terminal Startup Guide)

Open **three terminals** in the repository root (`autowiki/`):

1. **Terminal 1 — Express Backend (`http://localhost:3000`)**
   ```powershell
   npm run dev
   ```
2. **Terminal 2 — Inngest Development Server (`http://localhost:8288`)**
   ```powershell
   npx inngest-cli@latest dev -u http://localhost:3000/api/inngest
   ```
3. **Terminal 3 — React / Vite Frontend (`http://localhost:5173`)**
   ```powershell
   npm run frontend:dev
   ```

Open **`http://localhost:5173`** in your browser and click **Connect GitHub** to sign in.

---

## Testing & Build Commands

- **Run backend unit & Inngest orchestrator tests** (mocked; no DB, Gemini, or Pinecone credentials required):
  ```powershell
  npm test
  ```
- **Run syntax checks across backend files:**
  ```powershell
  node --check src/index.js
  ```
- **Build frontend for production (`frontend/dist/`):**
  ```powershell
  npm run frontend:build
  ```

---

## API Endpoint Reference

All `/api/github/*` and `/api/repos/*` endpoints require a valid HTTP-only `autowiki_session` cookie (`401` if missing or expired).

| Method & Path | Auth | Behavior / Response |
| :--- | :--- | :--- |
| `GET /` | Public | Health check (`{ ok: true, service: "autowiki-api" }`) |
| `ALL /api/inngest` | Inngest | Serves Inngest function (`index-repository`) |
| `POST /api/webhooks/github` | HMAC-SHA256 | Verifies `x-hub-signature-256`; queues `repo/index.requested` on branch `push` |
| `GET /api/auth/github` | Public | Redirects to GitHub OAuth with CSRF `autowiki_oauth_state` cookie |
| `GET /api/auth/github/callback` | OAuth State | Validates state, exchanges code, encrypts GitHub token, sets session cookie |
| `GET /api/auth/me` | Cookie | Returns `{ user }` (`id`, `githubId`, `username`, `name`, `email`, `avatarUrl`, `createdAt`) |
| `POST /api/auth/logout` | Origin + Cookie / API | Validates `Origin`/`Referer` when present, deletes session row, clears cookie |
| `GET /api/github/repos` | Cookie | Lists authenticated user's **public** GitHub repos (`?page=1&perPage=30`) |
| `GET /api/repos` | Cookie | Lists user's connected `Repository` records ordered by `updatedAt` desc |
| `GET /api/repos/:id` | Cookie | Returns `{ repository }` including `wikiPages` (`order` asc) and `chatSessions` |
| `POST /api/repos/index` | Cookie | Validates `github.com` URL/`fullName`, atomically prevents duplicate active jobs, queues indexing (`202`) |
| `GET /api/repos/:id/chats` | Cookie | Lists chat sessions for the repository (`_count.messages`) |
| `GET /api/repos/:id/chats/:chatId` | Cookie | Returns `{ chat }` with ordered `messages` (`role`, `content`, `sources`) |
| `DELETE /api/repos/:id/chats/:chatId` | Cookie | Deletes chat session and cascading messages (`{ ok: true }`) |
| `POST /api/repos/:id/chat` | Cookie | Accepts `{ question, chatId? }` when repo is `READY` (`409` otherwise); returns `{ chatId, answer, sources, userMessage, assistantMessage }` |

---

## Current Limitations & Deferred Features

- **Public repositories only:** OAuth scope requests `public_repo`, so `/api/github/repos` lists public repositories only.
- **Scanner limits:** Indexes up to `120` eligible text/code files (`<= 100 KB` each) per repository, skipping lockfiles and build directories (`node_modules`, `dist`, `.next`, `.git`, etc.).
- **No per-file tree API:** Individual indexed file lists and per-file chunk counts are not stored in PostgreSQL; `/files` shows aggregate repository metrics with file filters disabled.
- **No multi-run history table:** `Repository` stores only the latest sync snapshot (`status`, `lastIndexedAt`, `lastCommitSha`, `errorMessage`).
- **Read-only wiki & settings:** Editing/deleting/regenerating individual wiki pages, server PDF export, modifying tracked branches, custom glob exclusions, and disconnecting repositories are deferred.
- **Synchronous chat & vector-only citations:** `/api/repos/:id/chat` returns a single synchronous JSON response with unique retrieved file path strings (`sources: string[]`) rather than token streaming or line-number snippets.

---

## Troubleshooting

- **Repository stays stuck in `PENDING` forever:**
  Verify Terminal 2 is running `npx inngest-cli@latest dev -u http://localhost:3000/api/inngest` and inspect `http://localhost:8288` to ensure `index-repository` is registered.
- **Gemini `429 Too Many Requests` / free-tier quota exceeded:**
  Free-tier `gemini-embedding-001` allows 100 requests/minute. AutoWiki automatically honors Google's `RetryInfo.retryDelay` (e.g., `"48s"`) via Inngest `RetryAfterError`, preserves existing Pinecone vectors, and allows lowering `EMBEDDING_CONCURRENCY=1` / `EMBEDDING_BATCH_SIZE=20`.
- **Pinecone error `Vector dimension ... does not match the dimension of the index`:**
  Ensure your Pinecone index was created with **768 dimensions** and `PINECONE_EMBEDDING_DIMENSIONS=768` is set in `.env`.
- **GitHub OAuth callback error or redirect mismatch:**
  Confirm your GitHub OAuth App callback URL matches `GITHUB_CALLBACK_URL` (`http://localhost:3000/api/auth/github/callback`) and `FRONTEND_URL` matches `http://localhost:5173`.
- **PostgreSQL / Prisma migration errors:**
  Confirm PostgreSQL is reachable via `DATABASE_URL` and run `npm run db:generate` followed by `npm run db:migrate`.

---

## Security Architecture & Deployment Considerations

- **HTTPS, Cookies & OAuth Redirects:** Set `NODE_ENV=production` so `autowiki_session` and `autowiki_oauth_state` use `Secure: true` over HTTPS. Configure `FRONTEND_URL` (required HTTP/HTTPS origin in production; startup fails fast if missing/malformed) and `GITHUB_CALLBACK_URL`. Post-auth redirects are restricted to same-origin relative paths (`authRedirect.js`) and `POST /api/auth/logout` validates browser `Origin`/`Referer` headers against `FRONTEND_URL`.
- **HTTP Headers, Strict CORS & Body Limits:** `createApp()` disables `X-Powered-By`, applies Helmet CSP/security headers, enforces strict single-origin credentialed CORS from `FRONTEND_URL`, mounts `POST /api/webhooks/github` with `express.raw` (`WEBHOOK_BODY_LIMIT`, default `1mb`) ahead of `express.json` (`JSON_BODY_LIMIT`, default `100kb`), and sanitizes unexpected 5xx responses via `createErrorHandler()`.
- **Durable Webhook Replay Protection & Retention:** `POST /api/webhooks/github` verifies `x-hub-signature-256` against exact raw bytes and validates UUID `X-GitHub-Delivery` headers before atomically claiming `WebhookDelivery` in PostgreSQL (with `5m` stale-lease recovery and `7d` default retention). Schedule external cleanup for expired rows (`DELETE FROM "WebhookDelivery" WHERE "expiresAt" <= NOW();`).
- **Prompt Injection Boundaries & Chat Caps:** Wiki generation and RAG Q&A isolate repository trees, code chunks, and user prompts inside delimited untrusted-data blocks (`src/lib/rag.js`), while `/api/repos/:id/chat` enforces a `4,000`-character question cap and bounded conversation history.
- **Inngest Cloud:** Remove `INNGEST_DEV=1` and configure `INNGEST_SIGNING_KEY` and `INNGEST_EVENT_KEY` in production (`assertProductionInngestConfig` fails startup if misconfigured), pointing your Inngest app endpoint to `https://<api-domain>/api/inngest`.
- **Frontend Hosting & Reverse Proxies:** Express serves API routes only (`frontend/dist` is not served by `src/index.js`). Host `frontend/dist` behind the same domain/reverse proxy for `/api/*`, or configure `FRONTEND_URL` CORS and `VITE_API_BASE_URL` carefully (noting `sameSite: "lax"` session cookies require a shared parent site or same-origin proxy).
- **Rate Limiting Scope:** Express enforces per-user (`chat`, `index`, `github`) and per-IP (`auth`, `webhook`) `express-rate-limit` policies backed by process-local `MemoryStore`. For multi-instance deployments or reverse-proxy deployments, configure Express `trust proxy` explicitly for your ingress and back limiters with a shared store such as Redis.

---

## Author

**Nimit Jain** — Full-Stack AI Engineer | Software Developer  
[Portfolio](https://nimitjain-portfolio.vercel.app/) · [LinkedIn](https://www.linkedin.com/in/nimit-jain11/) · [GitHub](https://github.com/jnimit11)
