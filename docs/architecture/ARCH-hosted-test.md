# ARCH-hosted-test: the mock build on Railway for a few testers, and a second AI provider

> Amendment to `docs/architecture/ARCH-innovation-intake-app.md` (the "base ARCH") and `docs/architecture/ARCH-local-mock.md`. Nothing here replaces them except where a decision below says so.
> Trigger: Director decisions D-82, D-83, D-84, D-85, D-86, D-87 (`docs/requirements/REQ-innovation-intake-app.md`), and the Director's instruction "make it dependent on LLM_API_KEY, test local first".
> Status: DRAFT for the Director (GATE 1), updated to match what was built. Author: architect. Date: 2026-12-18.
> Code read: `backend/src/local/**` (server, config, deps, auth, personas, networkGuard, inlineJobQueue, docker, cli, blob, controls, faults, seed), `scripts/local*.sh`, `docker-compose.local.yml`, `frontend/vite.config.ts`, `frontend/src/platform/**`, `frontend/src/services/api.ts`, `frontend/src/test/build.test.ts`, `tools/sentinel-scan.mjs`, `eslint.config.js`, `tools/eslint-rules/index.js`, root and workspace `package.json`, `.gitignore`, `shared/src/ports/ai.ts`, `backend/src/adapters/openai/*`, `backend/src/adapters/secrets/envFile.ts`, `backend/src/usecases/ai/runJob.ts`, `backend/src/ai/tasks/*`, `backend/src/ai/evals/*/cli.ts`, `backend/scripts/*.ts`, `.github/workflows/ci.yml`.

## Changes since first draft (2026-12-18)

- **D-87: accounts replace the shared password.** `HOSTED_ACCESS_PASSWORD` is gone. `HOSTED_USERS` holds accounts (user name and password) as scrypt hashes. A hash is made with `npm run hosted:hash-password -- <username>`.
- **The session lasts one hour from sign-in.** `HOSTED_SESSION_MINUTES` sets it (5 to 720, default 60). Use does not extend it. The old 12-hour cookie is gone.
- **The sign-in contract is JSON.** `POST /access/sign-in`, `GET /access/session`, `POST /access/sign-out`. The server-built `/access` page, its style file, the form post and the `next` redirect are gone.
- **The sign-in page is part of the React hosted build.** It is drawn in place, with no redirect. Page files are served without the cookie. Every `/api/*` and `/local-blobs/*` route needs it.
- **The model is now `openai-gpt-4o`** on the OpenAI-compatible service. `openai-gpt-oss-120b` was tried first and rejected: it failed the routing evaluation and took 12 to 16 seconds per call (`docs/qa/EVAL-ai-real-runs.md`).
- **The reasoning allowance stays in the adapter.** It is harmless for a model that does not reason.
- **A sign-out button was built** in the hosted banner (Q7).
- Where the code and this document still differ, see "Known differences" at the end of §12.

Words used here:
- **Profile**: which AI service the app calls, with its settings. Two exist: `university` (today's) and `openaiCompatible` (new).
- **Gate**: the user name and password sign-in in front of the hosted site.
- **Account**: a user name and a password hash in `HOSTED_USERS`.
- **Persona**: a made-up person picked in the person picker. The `X-Local-Persona` header names it.
- **Fail closed**: when a setting is missing or wrong, the server refuses to start, rather than starting in a weaker way.
- **Reasoning model**: a model that writes hidden working text before its answer. That text costs output tokens. The model now in use (`openai-gpt-4o`) is not one, but the allowance stays.

---

## 1. Goal and non-goals

**Goal.**
- First, a developer can point the local run and the evaluation scripts at a non-University AI service by adding `LLM_API_KEY` to `.env`. The PM runs the real evaluations on the new model before anything hosted is built.
- Then, the local mock build (person picker, made-up data, no real sign-in) runs on Railway at one public web address, for a handful of testers.
- A non-technical colleague can use the hosted site from a guide with screenshots. The site seeds its own sample data on first start.

**Non-goals.**
- Not production. Production stays the AWS design in the base ARCH. Nothing here reaches a Lambda.
- Not a HIPAA environment. Made-up data only. The banner says so on every page.
- No real sign-in. The gate is a site account (D-87). Inside, anyone can act as any persona.
- No Anthropic adapter now (D-86). A later profile adds one value to `LLM_PROVIDER` and one adapter behind `LlmClient`; nothing else changes.
- No embeddings with the `openaiCompatible` profile. Similar-request lists use word matching, which is the existing fallback.
- No change to authorization. It stays in the handlers (`toHandler` and the use-cases), exactly as today.

---

## 2. The switches

### 2.1 AI profile selection (local and hosted)

The rule is the same everywhere: **if `LLM_API_KEY` is set, every AI chat call uses the `openaiCompatible` profile.**

| Where | Where `LLM_API_KEY` is read | Key set | Key not set |
|---|---|---|---|
| Local run (`npm run local`, `local:reset`, `local:reindex`) | the gitignored `.env` only | `openaiCompatible` from `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | `university`, exactly as today |
| Evaluation scripts (`npm run ai:eval-* --workspace backend`) | the gitignored `.env` only | `openaiCompatible` | `university`, exactly as today |
| Hosted test site | the process environment (a Railway variable) | `openaiCompatible` | **AI off**: no AI call is ever made; the site still works |
| Production (future Lambdas) | not read | not applicable | `university` only (base ARCH) |

- The non-secret settings `LLM_BASE_URL`, `LLM_MODEL`, `LLM_RESPONSE_FORMAT`, `LLM_REASONING_ALLOWANCE_TOKENS` and `LLM_PROVIDER` are read from the shell first, then from `.env` (local and evaluations). On the hosted site they are Railway variables.
- Local runs read keys only from `.env`. If `LLM_API_KEY` is set in the shell, the local run and the evaluation scripts refuse to start: "Keys are read only from .env. Unset LLM_API_KEY in the shell and put it in .env."
- The selection lives in one new module, `backend/src/adapters/llm/llmProfile.ts` (new). Every entry point calls it. No entry point decides on its own.
- Start-up, `local:reset` and every evaluation print one line, never the key:
  - `AI provider: OpenAI-compatible service at inference.do-ai.run, model openai-gpt-4o, response format json_schema. Key set: yes.`
  - `AI provider: University endpoint at us.api.openai.com, model gpt-4o, response format json_schema. Key set: no.`
  - Hosted without a key: `AI: off (LLM_API_KEY is not set). AI switches are treated as off.`

### 2.2 The hosted test mode switch

- **Name:** `HOSTED_TEST_MODE`. The only accepted value is `on`.
- **Where it is read:** `backend/src/local/hosted/config.ts` (new), function `loadHostedConfig(env)`. It is called only by the hosted entry point `backend/src/local/hosted/server.ts` (new).
- **Two explicit acts are needed:** start the hosted entry point (`npm run start:hosted`), **and** set `HOSTED_TEST_MODE=on`. Either one alone does nothing. The local entry point (`backend/src/local/server.ts`) never reads it.
- **Where the code lives:** every hosted file is under `backend/src/local/hosted/**` and `frontend/src/platform/mock/hosted/**`. So all six base ADR-5 layers apply to it unchanged: the lint rules, the sentinel export, the `@platform` alias, the sentinel scan, CDK refusal (when T33 builds it) and "no path in" from cloud code.

### 2.3 What each mode does

| Setting or behaviour | Local run | Hosted test | Production |
|---|---|---|---|
| Entry point | `backend/src/local/server.ts` | `backend/src/local/hosted/server.ts` (new) | `*.lambda.ts` (no local code) |
| `HOSTED_TEST_MODE` | not read | must be `on`, or refuse | never set (T33's CDK refusal adds `HOSTED_*` and `LLM_*`) |
| Bind address | `127.0.0.1` | `::` (all interfaces, behind Railway's proxy) | API Gateway |
| Port | `LOCAL_API_PORT`, default 3001 | `PORT` (given by Railway), required | not applicable |
| Accepted `Host` header | `127.0.0.1`, `localhost`, `[::1]` | exactly `HOSTED_PUBLIC_DOMAIN` (the health check answers any host) | not applicable |
| Sign-in | person picker | site account (user name and password), then person picker | Azure AD |
| Web pages | Vite dev server on 5173, proxying `/api` | built `frontend/dist-hosted`, served by the API server (same origin); no cookie needed for the files | `frontend/dist` on CloudFront |
| Database | DynamoDB Local at `127.0.0.1:8000` (non-loopback refused) | DynamoDB Local at `HOSTED_DYNAMODB_ENDPOINT` (a `*.railway.internal` name) | AWS DynamoDB |
| Uploaded files | `.local/blobs` | `HOSTED_DATA_DIR/blobs` on a Railway disk | S3 |
| AI chat | §2.1 | §2.1 | University only |
| University endpoint | allowed (pinned host) | refused at start (see §2.4) | the only one |
| Embeddings | `LOCAL_ITR_EMBED`, `university` profile only | off; no setting | base ARCH |
| AI feature switches | `LOCAL_ITR_*` | `HOSTED_ITR_*`; treated as off without a key | published definitions |
| Test controls (fault switches) | on | page hidden; changes refused (§9) | absent |
| Banner | MOCK MODE | TEST SITE (§5) | none |
| Outbound network guard | database + exactly one AI host | database + exactly one AI host, or database only without a key | none (IAM) |
| Sample data | `npm run local` (empty table only); `npm run local:reset` | automatic on start when the table is empty; reset by `HOSTED_RESET_STAMP` (§6) | none |
| AI call cap | none | `HOSTED_AI_DAILY_CAP` (§9) | SQS `maxConcurrency` (base ADR-6) |
| `LOCAL_*` variables | read | refused | refused by CDK (T33) |

### 2.4 Hosted start-up refusals (fail closed)

The hosted server exits with code 1 and one plain sentence for each of these. A message names the setting and the rule. It never echoes a value.

1. `HOSTED_TEST_MODE` is not exactly `on`.
2. `PORT` is missing or not a whole number from 1 to 65535.
3. `HOSTED_PUBLIC_DOMAIN` is missing, or is not a bare host name (letters, digits, dots, hyphens, at least one dot; no `https://`, no port, no path).
4. `HOSTED_USERS` is missing or empty, or an entry is not `username:scrypt$N$r$p$salt$hash`. Each entry needs a user name of 3 to 32 characters (letters, digits, `.`, `_`, `-`; compared without regard to case, no duplicates) and a valid scrypt hash: N a power of two from 16384 to 131072, r 8 to 16, p 1 to 4, a salt of at least 16 bytes and a 32-byte hash. A weaker hash refuses the start.
5. `HOSTED_SESSION_SECRET` is missing, shorter than 32 characters or longer than 512. `HOSTED_SESSION_MINUTES`, when set, is not a whole number from 5 to 720 (default 60).
6. `HOSTED_DYNAMODB_ENDPOINT` is missing, is not `http://<host>:<port>`, or its host is neither a `*.railway.internal` name nor a loopback address (loopback is for tests).
7. `HOSTED_DATA_DIR` (default `/data`) is not an absolute path, or a test file cannot be written and deleted there.
8. `frontend/dist-hosted/index.html` does not exist ("Run npm run build:hosted first").
9. A `.env` file exists at the repository root inside the container. The hosted site never reads one; its presence means a key file was copied in by mistake.
10. Any `LOCAL_*` variable is set ("LOCAL_ settings are for the local run; the hosted site uses HOSTED_ settings").
11. Any University setting is set: `OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_ALTERNATE_MODEL`, `OPENAI_RESPONSE_FORMAT`, `OPEN_AI_API_KEY`.
12. An unknown `HOSTED_*` or `LLM_*` name is set (catches typos such as `HOSTED_ITR_EMBED`, and the removed `HOSTED_ACCESS_PASSWORD`).
13. A `HOSTED_ITR_*` value is not `on` or `off`, or a forbidden pair is on (the same pairs as `backend/src/local/config.ts`: `AI` with `CHECKS_AI`, `AI` with `ROUTING_AI`).
14. `HOSTED_SEED_PROFILE` is not `frontDoor` or `classic`; `HOSTED_RESET_STAMP` is longer than 64 characters or uses characters other than letters, digits, `.`, `_`, `-`; `HOSTED_AI_DAILY_CAP` is not a whole number from 1 to 5000.
15. `LLM_BASE_URL` is set and its host is `us.api.openai.com` (the University endpoint), with or without a key.
16. With `LLM_API_KEY` set: `LLM_PROVIDER` is set to anything but `openaiCompatible` (unknown provider); `LLM_BASE_URL` or `LLM_MODEL` is missing or invalid (§7.2); `LLM_RESPONSE_FORMAT` or `LLM_REASONING_ALLOWANCE_TOKENS` is invalid.
17. DynamoDB Local does not answer within 120 seconds. (Railway then restarts the service, per its restart policy.)

A password's length (12 to 128) is checked when the hash is made, not at start: the server holds only the hash. Sign-in refuses a password longer than 128.

Without `LLM_API_KEY` the hosted site **starts**. It does not refuse. `HOSTED_ITR_*` values that are `on` are treated as off and the start line says so (§2.1, §7.7).

---

## 3. Serving

- **Bind and port.** `listen(PORT, '::')`. On Linux `::` also accepts IPv4. The local `listen()` in `backend/src/local/server.ts` keeps its loopback-only type.
- **Allowed hosts.** The existing DNS-rebinding guard in `backend/src/local/server.ts` becomes an option, `allowedHosts`, whose default is today's loopback set. The hosted server passes `new Set([HOSTED_PUBLIC_DOMAIN])`. Comparison is case-insensitive, with any `:port` removed. Set `HOSTED_PUBLIC_DOMAIN` to Railway's public domain (assumption A8: the reference `${{RAILWAY_PUBLIC_DOMAIN}}` works).
- **One request pipeline, in this order** (`backend/src/local/hosted/server.ts`):
  1. Security headers are set on every response (below).
  2. `GET /healthz` → 200 `{"status":"ok"}`, `cache-control: no-store`, for any `Host`. No data, no database call. Answered before the host check because Railway's health checker may use its own host name (assumption A6).
  3. Host check → 403 plain JSON for any other host.
  4. `GET /robots.txt` → `User-agent: *` / `Disallow: /`.
  5. Gate routes: `POST /access/sign-in`, `GET /access/session`, `POST /access/sign-out` (§4). Any other method on these paths → 405.
  6. Gate check, only for paths starting `/api/` or `/local-blobs/`. No valid cookie → 401 `{"error":{"code":"UNAUTHENTICATED","message":"Sign in to the test site first."}}`. There is no redirect. Page files need no cookie: they hold no data.
  7. `PUT` or `DELETE /api/local/controls` → 404 "Test switches are not available on the shared test site." (§9).
  8. Paths starting `/api/` or `/local-blobs/` → the existing local request listener (route manifest, `toHandler`, persona header, blob routes). `backend/src/local/server.ts` exports it as `createLocalRequestListener(options)`; `createLocalServer` keeps working as before by wrapping it.
  9. Everything else → static files. This includes `/access` itself: it is a client-side route, so it gets `index.html`, and the React build draws the sign-in page.
- **Static files** (`backend/src/local/hosted/web/static.ts`, new). Root: `frontend/dist-hosted`. `GET` and `HEAD` only.
  - A path that resolves to a file inside the root is served with a content type from a fixed list (`.html`, `.js`, `.css`, `.svg`, `.png`, `.ico`, `.woff2`, `.json`, `.txt`). Any other extension → 404.
  - The resolved path must stay inside the root; `..`, encoded `..`, and dot-files → 404.
  - `/assets/*` (hashed names) → `cache-control: public, max-age=31536000, immutable`. `index.html` → `no-store`. A symlink that leads out of the root → 404.
  - A path with no extension that is not a file → `index.html` (client-side routes such as `/submissions/<id>`).
- **Building the web pages for hosted mode** (`frontend/vite.config.ts`):
  - A new Vite mode, `hosted`. `vite build --mode hosted` aliases `@platform` to `frontend/src/platform/mock/hosted/index.ts` (new) and writes to `frontend/dist-hosted`.
  - `vite build` still refuses every other non-production mode, with today's message.
  - A small plugin checks the resolved output folder: mode `hosted` must write to a folder named `dist-hosted`; mode `production` must not. So mock code can never land in `frontend/dist`, the folder CDK will deploy.
  - Mode `hosted` keeps the existing meta `connect-src 'self'` and adds `<meta name="robots" content="noindex, nofollow">`.
  - The sentinel scan is unchanged. Its default folders (`tools/sentinel-scan.mjs`) do not include `frontend/dist-hosted`, on purpose: hosted output is mock output and is never deployed to AWS. `npm run build:all` and `npm run verify` do not build hosted output.
  - `frontend/dist-hosted/` is added to `.gitignore` (the existing `dist/` rule does not match it) and to the ESLint ignores in `eslint.config.js` (else `npm run lint` would lint built files).
  - New scripts: `frontend/package.json` `"build:hosted": "vite build --mode hosted"`; root `package.json` `"build:hosted": "npm run build:hosted --workspace frontend"` and `"start:hosted": "node --import tsx backend/src/local/hosted/server.ts"`.
- **Security headers** (`backend/src/local/hosted/web/headers.ts`, new). Set with `res.setHeader` before any handler runs, so a handler's own header wins (the blob download keeps its `content-security-policy: sandbox`).
  - Every response: `Strict-Transport-Security: max-age=31536000`; `X-Content-Type-Options: nosniff`; `Referrer-Policy: no-referrer`; `X-Frame-Options: DENY`; `X-Robots-Tag: noindex, nofollow`; `Permissions-Policy: camera=(), microphone=(), geolocation=()`; `Cross-Origin-Opener-Policy: same-origin`.
  - Web pages and their assets: `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`.
    - `style-src 'unsafe-inline'` is there because Fluent UI's styling engine (Griffel) adds style rules at run time. Scripts stay `'self'` only.
  - API responses, blobs and the three `/access/sign-in`, `/access/session`, `/access/sign-out` routes: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
  - The sign-in page is part of the web pages, so it gets the page policy. There is no separate sign-in policy.
  - Never add `'unsafe-eval'`. If a page breaks under this policy (the PDF or Excel export are the likely ones), the builder records which directive and the PM decides.

---

## 4. The access gate

Files: `backend/src/local/hosted/gate/**` (`gate.ts`, `accounts.ts`), `backend/src/local/hosted/hashPassword.ts`. One object, `createAccessGate({ users, secret, sessionMinutes, now, log })`, with `handle(req, res, url)` for the three gate routes and `sessionOf(req)` for the check. It replaces the shared password of D-83 (D-87).

- **Where the secrets come from.** `HOSTED_USERS` (accounts, as hashes) and `HOSTED_SESSION_SECRET`, Railway variables entered by the Director. Neither is in the repository, the image or any log. A password is never stored, only its hash.
- **Accounts.** `HOSTED_USERS` is a list of `username:scrypt$N$r$p$salt$hash` entries, separated by commas or new lines.
  - A user name is 3 to 32 characters (letters, digits, `.`, `_`, `-`), stored in lower case.
  - A hash is `scrypt` with a random salt (16 bytes), a 32-byte key, and the password normalised (NFKC). The tool writes N=32768, r=8, p=1 (about 80 ms and 32 MB per check). The server accepts N from 16384 to 131072, r 8 to 16, p 1 to 4 (§2.4, item 4).
  - `npm run hosted:hash-password -- <username>` reads the password from standard input (no echo at a terminal, never an argument), checks it is 12 to 128 characters, and prints one entry. The developer joins the entries and sets `HOSTED_USERS` in Railway.
- **The sign-in page.** It is part of the React hosted build (`frontend/src/platform/mock/hosted/`): `HostedAuthGate` asks `GET /access/session`, and when signed out draws `SignInPage` in place of the app, under the banner. The address does not change, so after signing in again the person is back on the same page, with the same persona.
  - It shows the heading "Sign in to the test site", the line "Ask the person who invited you for your user name and password.", labelled fields "User name" and "Password", and a button "Sign in". Enter submits.
  - A problem shows in a block with `role="alert"` that takes focus: "The user name or password is not right.", "Too many tries. Wait N minutes, then try again.", "Enter your user name and password.", or "Could not reach the test site. Check your connection and try again." Nothing says which of the two was wrong.
  - After a session ends while the person was working, it adds: "You were signed out after one hour. Sign in again to continue." It says this only once the hour is over; when the session ended earlier (signed out in another tab): "You are signed out. Sign in again to continue."
  - The server cookie is the session. Browser storage holds only small notes, never a user name, a password, a secret or typed words: the time the session ends (`localStorage`, `intake.hosted.endsAt`, a timestamp only, shared by the tabs so the page can say "after one hour" only when that is why; removed at sign-out), a mark that this tab was signed in (`sessionStorage`, `intake.hosted.signedIn`), and the id of the chosen sample person (`sessionStorage`).
- **Sign-in contract** (JSON, `cache-control: no-store`).
  - `POST /access/sign-in`, `content-type: application/json`, body at most 2 KB, `{ "username", "password" }`.
    - 204 and the cookie on success.
    - 401 `{"error":"invalid"}` for a wrong user name or password.
    - 429 `{"error":"tooMany","retryAfterSeconds":n}` with a `retry-after` header.
    - 400 `{"error":"badRequest"}` for a body that is not JSON of that shape.
  - `GET /access/session` → 200 `{"signedIn":true,"username","expiresAt"}` with a valid cookie, else 401 `{"signedIn":false}`.
  - `POST /access/sign-out` → 204 and the cookie cleared.
  - There is no `next` field and no redirect.
- **Timing.** An unknown user name is checked against a dummy hash at the default cost, so both failures take the same time. Hash comparison uses `crypto.timingSafeEqual`.
- **Cookie.**
  - Name `__Host-intake-access`. The `__Host-` prefix makes the browser insist on `Secure`, `Path=/` and no `Domain`.
  - Attributes: `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=<HOSTED_SESSION_MINUTES x 60>` (default 3600). One hour from sign-in; use does not extend it.
  - `SameSite=Lax`, not `Strict`, so a link from an email or the guide opens the site without a second sign-in. Cross-site writes are still blocked: they are not top-level `GET`s, and every API call needs the custom `X-Local-Persona` header, which a cross-site page cannot send without a CORS preflight the server never grants.
  - Value: `v1.<userBase64url>.<expiresEpochSeconds>.<accountTag>.<signature>`.
    - `accountTag` = the first 16 hex characters of `HMAC-SHA256(secret, "acct:<username>:<stored hash>")`. A new password or a removed account ends that person's session.
    - `signature` = base64url `HMAC-SHA256(secret, "v1.<user>.<expires>.<accountTag>")`.
    - It holds the user name and nothing else: no persona, no IP address.
  - Valid only when the version is `v1`, the signature matches (`timingSafeEqual`), the expiry is in the future and no more than one session length away, the account still exists, and the tag matches its current hash.
  - Cookies survive a restart, because the secret is a setting. Changing the secret signs everyone out.
- **Attempt limiting** (in memory; lost on restart, which is acceptable). A wrong user name or password counts once against each of three windows.
  - Per client: 5 wrong tries in 15 minutes. The client is `X-Real-IP`, else the first `X-Forwarded-For` entry, else the socket address (assumption A9).
  - Per user name: 5 wrong tries in 15 minutes (the typed name, cut to 64 characters).
  - Whole site: 30 wrong tries in one hour. This holds even if the client address can be faked.
  - While any window is full, `POST /access/sign-in` answers 429 with the wait in seconds. The developer can restart the service to clear it.
  - At most 10,000 keys per window; the oldest is dropped first.
- **What is reachable without the cookie:** `GET /healthz`, `GET /robots.txt`, `POST /access/sign-in`, `GET /access/session` (answers 401), `POST /access/sign-out`, and the web page files (`index.html`, `/assets/*`, and any client-side route, which gets `index.html`). Nothing else: not `/api/*`, not `/api/local/personas`, not `/api/local-blobs/*`, not `/local-blobs/*`.
- **With the persona header.** The gate answers "may this browser use the site". The persona header answers "who is acting". The gate runs first; then the existing `MockAuthenticator` (`backend/src/local/auth.ts`) and every handler's authorization run exactly as on a local run.
- **Logs.** One line per attempt: `{"level":"info","kind":"accessGate","outcome":"signedIn"|"failed"|"limited"|"signedOut"}`, with `user` added only when the name matches an existing account. Never the password, the typed text, the hash, the cookie value, the client address or the request body. The catch-all error path logs nothing from the request.

---

## 5. The banner

### 5.1 Exact text

- Label chip: **`TEST SITE`**
- Message: **`Made-up data only. Do not enter real patient or personal information.`**
- Region label for screen readers: `Test site notice`.
- Browser tab title prefix: `[TEST] ` (local stays `[MOCK] `).

### 5.2 Where it renders

- **Every app page.** `frontend/src/platform/mock/hosted/index.ts` (new) re-exports the mock platform and replaces a few exports:
  - `PlatformBanner`: `HostedBanner`, the existing `MockBanner` (`frontend/src/platform/mock/MockBanner.tsx`) given new optional props `label`, `message`, `regionLabel`, `showLocalLinks` and `extra` (defaults are today's words and links, so the local banner is unchanged). Hosted passes the §5.1 text and `showLocalLinks={false}` (no design gallery or test controls link). "Acting as … / Switch person" stays. When signed in it adds "Signed in as <user name>" and a button "Sign out of the test site". Sign-out ends the cookie, clears the chosen person and the cached lists, and shows the sign-in page.
  - `PlatformAuthGate`: `HostedAuthGate`. It checks the site session first and draws the sign-in page when signed out. When signed in it renders the existing `MockAuthGate` (`frontend/src/platform/mock/MockAuthGate.tsx`) given an optional `banner` prop and title prefix. Today that gate draws `MockBanner` directly on the picker screen, so without this change the picker would show the wrong banner.
  - `platformDocumentTitle`: `[TEST] <title>`.
  - `PlatformTestControls`: `null`, so the `/local/controls` route does not exist (`frontend/src/router/routes.tsx` already skips it when null).
  - `handleUnauthorized`: calls `GET /access/session`. Signed in (200) → the persona is unknown to the server, so clear it (today's behaviour). Signed out (401) → the session ended, so show the sign-in page in place with the line above, and keep the persona so the same person returns to the same page. If the check itself fails, nothing changes. Without this, `frontend/src/services/api.ts` would send an expired visitor back to the picker in a loop.
- **The sign-in page.** It is drawn under the same banner (`HostedBanner`), so it shows the same label and message at the top, as a region with the same label.
- `RootLayout` (`frontend/src/components/layout/RootLayout.tsx`) already renders `PlatformBanner` on every page; it does not change.

---

## 6. Data

- **Database service.** A second Railway service named `dynamodb`, built from `deploy/railway/dynamodb.Dockerfile` (new): `FROM amazon/dynamodb-local:3.3.2` (the tag in `docker-compose.local.yml` and `.github/workflows/ci.yml`), `USER root` (as the compose file does, so it can write to the disk), and the compose file's command `-jar DynamoDBLocal.jar -sharedDb -dbPath /home/dynamodblocal/data`. A Railway disk is mounted at `/home/dynamodblocal/data`. It has no public domain. The app reaches it at `http://dynamodb.railway.internal:8000` (assumption A3).
- **Table.** Stage is fixed to `hosted`, so the table is `tableName('hosted')` = `innovation-intake-hosted-main` (`backend/src/adapters/table/schema.ts`). Start-up waits for the database (`waitForDynamo`, 120 s), then calls `ensureTable` (`backend/src/adapters/dynamodb/tableAdmin.ts`). The storage code is unchanged: the same `DynamoItemTable`, repositories and dummy local credentials (`backend/src/adapters/dynamodb/client.ts`).
- **Seeding on first start.** After `ensureTable`, start-up calls the existing `runSeed` (`backend/src/local/seed/index.ts`) with `HOSTED_SEED_PROFILE` (default `frontDoor`), the effective `HOSTED_ITR_*` switches, `sampleSetup` true only for `classic`, and `clockStart = seedClockStart(now)`. `runSeed` adds scenarios only when the catalog is empty, so a restart adds nothing. The server listens only after seeding finishes; until then the health check fails, which Railway expects during a deploy.
- **AI switches take effect only when data is seeded.** Bootstrap publishes a request type only when it has no published version (`backend/src/usecases/admin/bootstrap.ts`). Turning a `HOSTED_ITR_*` switch on later therefore needs a reset (next bullet). This matches the local rule ("the next reset publishes...").
- **Developer-only reset.** Setting: `HOSTED_RESET_STAMP` (any short text, for example `2026-12-18-1`).
  - On start, the server reads one marker item (`pk = HOSTED#META`, `sk = RESET_STAMP`) through `ItemTable.get`.
  - If `HOSTED_RESET_STAMP` is set and differs from the marker: drop the table, empty `HOSTED_DATA_DIR/blobs`, create the table, seed, then write the marker with a `put` through `ItemTable.transact`. The marker is written last, so a reset that fails half-way runs again on the next start.
  - The developer changes the value in Railway; Railway redeploys (assumption A7); the reset happens once. Testers have no Railway access, so they cannot reset.
  - The marker is in the table, not on the app disk, so losing the app disk never triggers a reset by itself.
  - No HTTP reset endpoint exists. That keeps the public attack surface to the gate.
- **Uploaded files.** `DiskBlobStore` (`backend/src/local/blob/DiskBlobStore.ts`), unchanged, with root `HOSTED_DATA_DIR/blobs`. A Railway disk is mounted at `HOSTED_DATA_DIR` (default `/data`) on the app service. The signed upload and download links are same-origin (`/api/local-blobs/...`), so the gate cookie is sent with them. The sample virus check runs as on a local run; its labels say "local only", which is acceptable on a test site.
- **What a redeploy loses.**
  - Always, even with disks: anything in memory. AI jobs in flight (they end as failed once their lock expires; the person presses Retry), attempt counters, the daily AI count, the test-control state, and open download links (their signing key is random per process; reloading the page fixes them).
  - Without the database disk: the whole table. The next start finds it empty and seeds again. Testers' work is gone.
  - Without the app disk: the bytes of uploaded files. Their records remain, and downloads fail with "not found".

---

## 7. AI providers

### 7.1 Profiles and their settings

| Profile | When | Settings | Key |
|---|---|---|---|
| `university` | `LLM_API_KEY` not set (local and evaluations) | `OPENAI_BASE_URL` (must be exactly `https://us.api.openai.com/v1`), `OPENAI_MODEL`, `OPENAI_ALTERNATE_MODEL`, `OPENAI_RESPONSE_FORMAT`: unchanged | `OPEN_AI_API_KEY` in `.env` |
| `openaiCompatible` | `LLM_API_KEY` set | `LLM_PROVIDER` (optional; only `openaiCompatible`), `LLM_BASE_URL`, `LLM_MODEL`, `LLM_RESPONSE_FORMAT`, `LLM_REASONING_ALLOWANCE_TOKENS` | `LLM_API_KEY` (`.env` locally; Railway variable hosted) |

Values for D-86, with the model changed after the first draft: `LLM_BASE_URL=https://inference.do-ai.run`, `LLM_MODEL=openai-gpt-4o`, `LLM_RESPONSE_FORMAT=json_schema`, `LLM_REASONING_ALLOWANCE_TOKENS=4096`.

This service and model are for the hosted test site with made-up data only. They are not covered by the University agreement.

`openai-gpt-oss-120b` (the model named in D-86) was tried first and rejected. It failed the routing-adds pass rule (wrong adds 0.299 per request) and took 12 to 16 seconds per call. `openai-gpt-4o` passed the same rule on three runs in a row, at about 1 second per call. Details: `docs/qa/EVAL-ai-real-runs.md`.

### 7.2 The `openaiCompatible` settings, exactly

- `LLM_BASE_URL`: required. `https://` plus a host, with no path (a single trailing `/` is removed), no query, no fragment, no user name, and port 443. Host must not be `us.api.openai.com`.
- **Chat path.** The adapter posts to `${LLM_BASE_URL}/v1/chat/completions`. The PM's real probe confirmed this path for `https://inference.do-ai.run`. An `LLM_BASE_URL` that already ends in `/v1` is refused, with the message "LLM_BASE_URL is the service address only, such as https://inference.do-ai.run; the app adds /v1/chat/completions."
- `LLM_MODEL`: required. 1 to 100 characters from `A–Z a–z 0–9 . _ : / -`.
- `LLM_RESPONSE_FORMAT`: `json_schema` (default; the probe showed strict schema works) or `json_object`.
- `LLM_REASONING_ALLOWANCE_TOKENS`: whole number from 0 to 16384; default 4096 (§7.4).
- `LLM_API_KEY`: a secret. Empty, or containing a space or control character, is treated as not set (the same rule the University client uses).

### 7.3 The adapters

| File | Implements | Status |
|---|---|---|
| `backend/src/adapters/openai/chatCompletionsWire.ts` | one function, `postChatCompletion(...)`: builds the body, runs the attempt timer and retries, parses the reply | new, extracted from the University client |
| `backend/src/adapters/openai/OpenAiHipaaClient.ts` | `LlmClient` (`shared/src/ports/ai.ts`), University profile | changed: calls the wire function; the pin is untouched |
| `backend/src/adapters/openai/OpenAiCompatibleClient.ts` | `LlmClient`, `openaiCompatible` profile; also exports `compatibleSettingsFrom(settings)` | new |
| `backend/src/adapters/llm/llmProfile.ts` | `selectLlmProfile`, `createLlmClient`, `describeProfile`, `assertEmbeddingsAllowed` | new |
| `backend/src/adapters/llm/disabled.ts` | `DisabledLlmClient` and `DisabledEmbeddingClient`: throw `LlmError('not_configured')` and touch no network | new |
| `backend/src/adapters/secrets/processEnv.ts` | `SecretProvider` over `process.env`, limited to the names it is given (hosted reads only `LLM_API_KEY`) | new |

- **The University pin is not weakened.**
  - `assertAllowedBaseUrl` stays in the `OpenAiHipaaClient` constructor and in `openAiSettingsFromEnv`.
  - The wire module knows nothing about hosts. It takes a full URL from its caller.
  - `OpenAiCompatibleClient`'s constructor refuses the University host and anything not `https`.
  - No flag, option or subclass lets either client skip its own check.
  - `BACKOFF_MS` stays exported from `backend/src/adapters/openai/OpenAiHipaaClient.ts`, so `backend/src/adapters/openai/OpenAiEmbeddingClient.ts` does not change.
  - **Tripwire:** if extracting the wire code needs any change to `backend/test/ai/openAiClient.test.ts` other than an import, stop and copy the code into the new client instead.
- **Request body (both profiles).** `model`, `messages`, `temperature: 0` (the probe confirmed it is accepted), `max_tokens` (§7.4), and `response_format` from the request's `mode`: `json_schema` (strict, named `<task>_result`) or `json_object`. `redirect: 'error'`. `Authorization: Bearer <key>`, read from the `SecretProvider` at call time.
- **Model rule.** As today: a request may name only the configured model. The `openaiCompatible` profile has no alternate model, so a task set to `alternate` fails `not_configured` (no seeded task uses it).
- **Reading the reply.**
  - Read only `choices[0].message.content`.
  - Never read, keep, return or log the reasoning field (`reasoning` or `reasoning_content`). The typed reply shape in the wire module does not even declare it.
  - `finish_reason: "length"` (a cut-off reply) → `LlmError('invalid_output')`.
  - Content that is not a string, or not JSON → `invalid_output`.
- **Error mapping (both profiles, unchanged):** 401 and 403 → `not_configured`; 429 → `rate_limited`; 5xx and network failure → `unavailable` (retried); any other 4xx → `unavailable` (not retried); an attempt that runs out of time → `timeout`. Errors carry a code only: never the key, prompt, reply or reasoning text.
- **Token usage.** `usage.prompt_tokens` → `inputTokens`; `usage.completion_tokens` → `outputTokens`. The probe confirmed both. Reasoning tokens are inside `completion_tokens`, so the job's metadata log shows the real cost.
- **Time-outs and which layer retries.**
  - The client retries. Per attempt it uses the task's `deadline.attemptMs` (IT request tasks: 30 s) and retries `deadline.retries` times (IT request tasks: 1), or 60 s and 2 retries when a task has no deadline. Back-off is 750 ms, doubling. Time-outs are retried only when the task has a deadline. This is today's behaviour, now shared by both profiles.
  - `generateWithin` in `backend/src/usecases/ai/runJob.ts` is a backstop timer only. It never retries.
  - The job runner never retries. The person's **Retry** button starts a new job.
  - The first probe measured about 2 s per call. `openai-gpt-4o` measures about 1 to 1.2 s per call; `openai-gpt-oss-120b` took 12 to 16 s, still inside 30 s but too slow to use. Both are well inside the 30 s attempt time.

### 7.4 Output-token allowance for a reasoning model

- The allowance was designed for `openai-gpt-oss-120b`, which spends 65 to 84 output tokens to answer in 5, because reasoning tokens count as output. The routing-adds cap is 600 today (`ROUTING_ADDS_MAX_OUTPUT_TOKENS` in `backend/src/ai/tasks/routingAdds.ts`), so a real reply could be cut off.
- **Design: an additive allowance per profile.** The `openaiCompatible` client sends `max_tokens = min(32768, base + LLM_REASONING_ALLOWANCE_TOKENS)`, where `base` is the request's `maxOutputTokens` (clamped to 1–4096) or 4096 when absent. The `university` profile adds nothing.
- Additive, not a multiplier, because reasoning length depends on how hard the task is, not on how long the answer is.
- A larger cap costs nothing unless the tokens are used. A cut-off reply still fails as `invalid_output` and the person can retry.
- Tasks do not change. The allowance lives in the adapter.
- **Kept after the model change.** `openai-gpt-4o` does not reason, so the extra tokens go unused and cost nothing. Keeping the allowance means a later switch to a reasoning model needs no code change.
- **Reverse if:** an evaluation shows `invalid_output` from cut-offs with 4096. Then raise the setting, not the code.

### 7.5 Structured output, and a provider that ignores the schema

- `LLM_RESPONSE_FORMAT` (or `OPENAI_RESPONSE_FORMAT` for `university`) sets `deps.aiResponseFormat`. Every task builder reads it.
  - With `json_object`, every task also writes the JSON Schema into the prompt (checked: `buildPrefillRequest` in `backend/src/ai/tasks/prefill.ts`, `buildRoutingAddsRequest` in `backend/src/ai/tasks/routingAdds.ts`, and the builders in `backend/src/ai/tasks/doorDraft.ts`, `backend/src/ai/tasks/committeeSummary.ts`, `backend/src/ai/tasks/followUps.ts`, `backend/src/ai/tasks/domainScore.ts`).
- **The app already checks the shape in code; nothing trusts the provider.** Checked in `backend/src/usecases/ai/runJob.ts` and the task files:
  - A reply that is not a JSON object → `invalid_output`. The job fails, and the person sees "The AI service sent back something we could not use. Try again, or answer the questions yourself." (`shared/src/api/ai.ts`).
  - Unknown keys are dropped and counted (`interpretPrefill`: `unknownKey`).
  - A wrong shape or value is dropped (`shape`, `value`).
  - A quote that is not found in the person's own text is dropped (`quote`).
  - Nothing is suggested for a question that already has an answer.
  - So a provider that ignores the schema gives fewer suggestions, or a failed job with Retry. It never gives a bad answer stored as if it were good.

### 7.6 Outbound network guard per profile

The existing `installNetworkGuard` (`backend/src/local/networkGuard.ts`) is reused unchanged. The list passed to it is the database plus exactly one AI host:

| Run | Allowed outbound destinations |
|---|---|
| Local, `university` | `127.0.0.1:8000` and `us.api.openai.com:443` (today) |
| Local, `openaiCompatible` | `127.0.0.1:8000` and `<LLM_BASE_URL host>:443` only. The University host is blocked. |
| Hosted, key set | `<HOSTED_DYNAMODB_ENDPOINT host>:<port>` and `<LLM_BASE_URL host>:443` only |
| Hosted, no key | the database only |
| `local:reset`, `prepare` (`backend/src/local/cli.ts`) | the database only (today) |
| `local:reindex` (`backend/scripts/reindex.ts`) | the database, plus `us.api.openai.com:443` only when `LOCAL_ITR_EMBED=on` (today) |

- **Embeddings.** `assertEmbeddingsAllowed(profile, embed)` refuses `LOCAL_ITR_EMBED=on` when the profile is `openaiCompatible`: "Embeddings are not available with LLM_API_KEY set. Turn LOCAL_ITR_EMBED off, or remove LLM_API_KEY from .env." It runs in `backend/src/local/server.ts`, `backend/src/local/cli.ts` and `backend/scripts/reindex.ts`. With `openaiCompatible`, the embedding client is `DisabledEmbeddingClient`, and the University key is not used at all. The hosted site always passes `embed: false`.

### 7.7 What each AI switch needs, and how the frontend learns a feature is off

- **How the frontend learns.** It shows an AI feature only when the published definition lists that AI task for the stage. It reads this from `/api/types` (`aiDraft`, used in `frontend/src/pages/Intake/IntakeForm.tsx`), door actions (`actions.aiDraft` in `frontend/src/components/doors/DoorWork.tsx`) and `definition.aiTasks` (`frontend/src/pages/Workspace/WorkspaceLoaded.tsx`, `frontend/src/pages/DomainReview/DomainReview.tsx`, `frontend/src/pages/Governance/Governance.tsx`). There is no AI capability flag in `/api/me` (`shared/src/api/me.ts`).
- **So, on the hosted site without a key, AI buttons are hidden.** The switches are treated as off, the seed publishes no AI tasks, and routing works by the fixed rules.
  - One exception: data seeded earlier **with** AI tasks (a key was set then). Those buttons still show, and a job fails with the existing message "AI help is not set up on this system...". The start line warns about it: "AI tasks are published but no key is set: AI buttons will say AI is not set up. Change HOSTED_RESET_STAMP to seed again without them."
- **The switches and the evaluation each one needs** on the chosen provider and model before it is turned on:

| Hosted switch (local twin) | What it publishes | Evaluation that must pass first (PM only) |
|---|---|---|
| `HOSTED_ITR_AI` (`LOCAL_ITR_AI`) | AI-suggested routing answers (prefill) | `npm run ai:eval-routing --workspace backend -- --real-endpoint-yes` |
| `HOSTED_ITR_CHECKS_AI` (`LOCAL_ITR_CHECKS_AI`) | AI layer of the checks before Send | `npm run ai:eval-checks --workspace backend -- --real-endpoint-yes` |
| `HOSTED_ITR_BRIEF` (`LOCAL_ITR_BRIEF`) | domain brief on each IT domain's door (word-matched past requests) | `npm run ai:eval-brief --workspace backend -- --real-endpoint-yes` |
| `HOSTED_ITR_INSIGHTS` (`LOCAL_ITR_INSIGHTS`) | combined insights for governance | `npm run ai:eval-summary --workspace backend -- --real-endpoint-yes` |
| `HOSTED_ITR_ROUTING_AI` (`LOCAL_ITR_ROUTING_AI`) | AI adds domains after Send | `npm run ai:eval-routing-adds --workspace backend -- --real-endpoint-yes` |

- Every switch defaults to `off`. The PM records each result in `docs/qa/EVAL-ai-real-runs.md` with the profile, host and model printed by the script.
- `HOSTED_SEED_PROFILE=classic` publishes the older request types, which carry AI tasks without switches and have no evaluation on this model. Recommendation: keep `frontDoor` on the hosted site (question Q6).

### 7.8 How the evaluation scripts choose a profile

- Each of `backend/src/ai/evals/{routing,checks,brief,summary,routingAdds}/cli.ts` replaces its own `openAiSettingsFromEnv` and key check with `selectLlmProfile` (the §2.1 rule). Its `makeClient` receives the profile, not `OpenAiSettings`.
- `backend/scripts/ai-eval-{routing,checks,brief,summary,routing-adds}.ts` build the client with `createLlmClient(profile, secrets)`.
- `--real-endpoint-yes` is still required. Without it the scripted runs behave exactly as today.
- Refusal and report lines name the profile, host, model and response format. "University HIPAA AI endpoint" is printed only for the `university` profile. Each line still prints counts only: never a prompt, reply, reasoning text, quote or key.
- `routingAdds` with `alternate` and the `openaiCompatible` profile → refused: "The OpenAI-compatible profile has one model; run with the default setting."
- `backend/scripts/ai-eval-similar.ts` (embeddings) and `backend/scripts/aiVerify.ts` do not change. Both stay on the `university` profile. The PM's probe already confirmed the new service.
- The developer pastes `LLM_BASE_URL`, `LLM_MODEL` and `LLM_API_KEY` into `.env`. Nobody copies keys between projects. To evaluate on the University endpoint again, remove the `LLM_API_KEY` line.

---

## 8. Deployment files

| File | Status | Contents |
|---|---|---|
| `deploy/railway/app.Dockerfile` | new | see below |
| `deploy/railway/dynamodb.Dockerfile` | new | §6 |
| `deploy/railway/app.railway.json` | new | build: `DOCKERFILE`, `dockerfilePath: deploy/railway/app.Dockerfile`; deploy: `healthcheckPath: /healthz`, `healthcheckTimeout: 300`, `restartPolicyType: ON_FAILURE`, `restartPolicyMaxRetries: 5`, `numReplicas: 1` |
| `deploy/railway/dynamodb.railway.json` | new | build: `DOCKERFILE`, `dockerfilePath: deploy/railway/dynamodb.Dockerfile`; deploy: `restartPolicyType: ON_FAILURE`, `numReplicas: 1`; no health check path (it does not speak plain HTTP `GET /`) |
| `.dockerignore` | new | `.git`, `.github`, `.claude`, `**/node_modules`, `**/dist`, `**/dist-hosted`, `.local`, `.env`, `.env.*`, `secrets.enc.env`, `.sops.yaml`, `docs`, `**/coverage`, `**/*.log`, `.DS_Store`, `dynamodb-local-metadata.json` |

- **`deploy/railway/app.Dockerfile` (new), in order:**
  1. `FROM node:26-bookworm-slim` (major version from `.nvmrc`; the builder may pin a digest).
  2. `WORKDIR /app`.
  3. Copy `package.json`, `package-lock.json`, `.npmrc` and the four workspace `package.json` files; `RUN npm ci`. Do not set `NODE_ENV=production` before this, because the build needs Vite and the start needs `tsx` (both dev dependencies).
  4. `COPY . .` (`.dockerignore` keeps secrets, docs and local data out).
  5. `RUN npm run build:hosted`.
  6. `USER node` (non-root, user id 1000).
  7. `CMD ["node", "--import", "tsx", "backend/src/local/hosted/server.ts"]` (the same command as `start:hosted`, without `npm` in between, so stop signals reach Node).
- The README at `deploy/railway/README.md` gives the setup steps and the same variable list.
- `HOSTED_TEST_MODE` is **not** baked into the image. It is a Railway variable, so the explicit choice is visible there.
- Railway services pick their config file in the service settings (assumption A5).
- **Disk ownership.** Railway may mount disks owned by root (assumption A4). The app runs as `node`, so start-up check 7 fails if it cannot write. That failure is visible in the deploy log. The fix is a Railway setting (question Q10), never a code change that runs the app as root.

**Railway services and variables.** No value below is a real secret. Real values are entered only in Railway.

| Variable | Service | Example value | Secret? |
|---|---|---|---|
| `HOSTED_TEST_MODE` | app | `on` | no |
| `PORT` | app | set by Railway | no |
| `HOSTED_PUBLIC_DOMAIN` | app | `${{RAILWAY_PUBLIC_DOMAIN}}` (for example `intake-test.up.railway.app`) | no |
| `HOSTED_USERS` | app | `tester-one:scrypt$...` entries, comma separated, made with `npm run hosted:hash-password -- <username>` (passwords of 12 to 128 characters) | **yes** (hashes only) |
| `HOSTED_SESSION_SECRET` | app | random, at least 32 characters (for example from `openssl rand -base64 48`) | **yes** |
| `HOSTED_SESSION_MINUTES` | app | `60` (5 to 720; optional) | no |
| `HOSTED_DYNAMODB_ENDPOINT` | app | `http://dynamodb.railway.internal:8000` | no |
| `HOSTED_DATA_DIR` | app | `/data` (where the app disk is mounted) | no |
| `HOSTED_SEED_PROFILE` | app | `frontDoor` | no |
| `HOSTED_RESET_STAMP` | app | `2026-12-18-1` (change it to reset) | no |
| `HOSTED_AI_DAILY_CAP` | app | `300` | no |
| `HOSTED_ITR_AI`, `HOSTED_ITR_CHECKS_AI`, `HOSTED_ITR_BRIEF`, `HOSTED_ITR_INSIGHTS`, `HOSTED_ITR_ROUTING_AI` | app | `off` until the evaluation passes | no |
| `LLM_PROVIDER` | app | `openaiCompatible` (optional) | no |
| `LLM_BASE_URL` | app | `https://inference.do-ai.run` | no |
| `LLM_MODEL` | app | `openai-gpt-4o` | no |
| `LLM_RESPONSE_FORMAT` | app | `json_schema` | no |
| `LLM_REASONING_ALLOWANCE_TOKENS` | app | `4096` (unused by `openai-gpt-4o`) | no |
| `LLM_API_KEY` | app | entered by the Director | **yes** |
| (none) | dynamodb | disk at `/home/dynamodblocal/data`; no public domain; service name must be `dynamodb` | — |

---

## 9. Threats and how each is handled

| Threat | Handling |
|---|---|
| The address is public | Gate in front of every data route (`/api/*`, `/local-blobs/*`); the health check, robots file, sign-in routes and the web page files (which hold no data) are open; `noindex` header, meta tag and robots file; exact `Host` check; security headers and CSP. |
| Password guessing | Minimum 12 characters; salted scrypt hashes, so a leaked variable does not give passwords; constant-time comparison; an unknown user name costs the same time as a wrong password; 5 wrong tries per client and 5 per user name in 15 minutes; 30 per hour for the whole site; a session lasts one hour. A random 12-character password cannot be guessed at 30 tries an hour. Side effect, accepted: anyone can lock sign-in for up to an hour, or lock one account for 15 minutes; the developer can restart the service. |
| A tester acts as any persona, including Admin | Accepted by design (D-83). Authorization stays in the handlers, so a persona can do only what that role may do. A tester who changes shared data (for example publishes a definition) affects everyone; the developer resets with `HOSTED_RESET_STAMP`. |
| One tester's fault switch breaks the site for everyone | Test controls are global to the server, so on the hosted site the page is hidden and `PUT`/`DELETE /api/local/controls` are refused. Failure paths stay testable on a local run. A non-technical tester following a guide would otherwise see random failures they cannot explain. |
| Prompt injection | Unchanged. Prompts neutralise the person's text, quotes are checked against it, and AI output is a suggestion until a person accepts it (§7.5). |
| Logs | Railway keeps stdout. Lines are metadata only: job outcome codes, token counts, gate outcomes (with the user name only for an existing account). Never the password, hash, cookie, key, prompt, reply, reasoning text or client address. Start-up prints host and model only. |
| The public repository | No secret in any file: deploy files hold names only (the account hashes are a Railway variable, not a file); `.dockerignore` keeps `.env`, `secrets.enc.env`, `.sops.yaml` and `docs/` out of the image; start-up refuses a `.env` in the container; gitleaks runs in CI; examples in this document are placeholders. |
| Someone hammers the AI to run up cost | `DailyCapLlmClient` (`backend/src/local/hosted/dailyCap.ts`, new) wraps the hosted client. It counts `generate` calls per UTC day, in memory. Past `HOSTED_AI_DAILY_CAP` (default 300) it throws `LlmError('rate_limited')` before any network call, and the person sees the existing "busy" message. The count is per call, not per HTTP attempt. It restarts at zero on a redeploy, which only someone with Railway access can cause. The existing per-request job lock already allows one running job per task. Recommendation: also set a spend limit on the AI account (Q3). |
| The hosted mode leaks into production | All hosted code sits under `local/**` and `platform/mock/**`, with the sentinel and lint rules; `frontend/dist` can only hold a production build; T33's CDK refusal must add `HOSTED_*` and `LLM_*` to `LOCAL_*`, `AUTH_MODE` and `VITE_AUTH_MODE`. |
| The University endpoint is used from the hosted site | Refused at start: any University setting, or an `LLM_BASE_URL` at `us.api.openai.com`. The network guard does not list the University host. The compatible client's constructor refuses it too. |

---

## 10. Tests the builder must write

- **Profile selection (local and evaluations).**
  - No `LLM_API_KEY` in `.env` → `university`. The client built is `OpenAiHipaaClient` with today's settings. Printed line as in §2.1.
  - `LLM_API_KEY` in `.env` → `openaiCompatible`. Missing or invalid `LLM_BASE_URL` or `LLM_MODEL` → refusal. A URL ending `/v1` → refusal. Host `us.api.openai.com` → refusal. `LLM_API_KEY` in the shell → refusal.
  - Shell settings override `.env` settings.
  - `LOCAL_ITR_EMBED=on` with `openaiCompatible` → refusal in `backend/src/local/server.ts`, `backend/src/local/cli.ts` and `backend/scripts/reindex.ts`.
  - No printed line ever contains the key (spy on `console.log` with a recognisable fake key).
- **`OpenAiCompatibleClient`, with a fake `fetch`.**
  - It posts to `https://inference.do-ai.run/v1/chat/completions` with `redirect: 'error'`, `temperature: 0`, the request's `response_format`, and `max_tokens` = base + allowance, capped at 32768 (cases: 600 + 4096; absent → 4096 + 4096).
  - A reply carrying a reasoning field with a recognisable string: `LlmResponse.json` comes from `content` only, and the string appears in no error, return value or log.
  - `finish_reason: "length"` → `invalid_output`. Each status code maps as in §7.3. 429 then 200 → success after one retry. A time-out is retried only with a deadline.
  - It reads `LLM_API_KEY` from the `SecretProvider`; missing → `not_configured` and no `fetch` call.
- **University client unchanged.** `backend/test/ai/openAiClient.test.ts`, `backend/test/ai/noTextLeaks.test.ts`, `backend/test/ai/networkGuard.openai.test.ts` and `backend/test/ai/noRealKey.test.ts` pass without edits (`backend/test/ai/noRealKey.test.ts` gains one added case: `LLM_API_KEY` is absent or obviously fake in the test process).
- **Network guard per profile.** For each row of §7.6, the list given to `installNetworkGuard` is exactly that row (a spy on the list, plus one real connection attempt to `us.api.openai.com:443` that is blocked under `openaiCompatible`).
- **Evaluation CLIs.** Scripted runs are unchanged. With `--real-endpoint-yes` and a fake secret provider holding `LLM_API_KEY`, `makeClient` receives the `openaiCompatible` profile and the report header names its host and model. Without `LLM_API_KEY` it receives `university`, as before.
- **Hosted start-up refusals.** One test per item of §2.4, each asserting the message names the setting and does not contain the value.
- **Gate.**
  - No cookie: `GET /api/me` → 401. `GET /`, `/access` and `/assets/*` → the page files, with no cookie.
  - Wrong password, unknown user name → 401 `{"error":"invalid"}` for both; right password → 204 and a cookie with `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age=3600`, name `__Host-intake-access`. `HOSTED_SESSION_MINUTES` changes the `Max-Age`.
  - The session ends one hour after sign-in, not after the last use (fake clock). Tampered, expired, wrong-version, removed-account or changed-hash cookie → rejected.
  - Bad body or wrong content type → 400. Wrong method on a gate route → 405.
  - 6th wrong try from one client → 429; 6th wrong try for one user name from different clients → 429; 31st wrong try site-wide → 429. `retryAfterSeconds` is right. Window expiry with a fake clock.
  - The password, hash and cookie value never appear in logged lines (log spy).
  - `/access/session` → 200 with the user name, or 401. `/access/sign-out` → 204 and the cookie cleared.
  - Accounts: a weak or malformed hash, a bad user name and a duplicate user name each refuse the start. `hosted:hash-password` rejects a password under 12 or over 128 characters and prints an entry that `verifyPassword` accepts.
- **Static serving and headers.** `index.html` for `/` and for `/submissions/abc`; hashed asset with the long cache header; `/../package.json` and `/%2e%2e/package.json` → 404; `/.env` → 404; unknown extension → 404. Every response carries the §3 headers. The blob download keeps `sandbox`. `/healthz` answers 200 for any `Host`; another `Host` on `/` → 403. A page file needs no cookie; the same request to `/api/*` does.
- **Hosted integration (in process).** A hosted server over test dependencies (`backend/test/helpers/deps.ts`), a temporary static folder and a fake AI client: sign in with an account, then `GET /api/me` with a persona → 200; `PUT /api/local/controls` → 404; daily cap: call `cap + 1` → the last fails `rate_limited` with no inner call.
- **Seeding and reset.** Empty table → seeded once; second start → nothing added; a changed `HOSTED_RESET_STAMP` → reset once and marker written; a failure before the marker → reset runs again.
- **Banner.** Hosted platform: the picker screen and an app page both show `TEST SITE` and the exact message in a region named `Test site notice`; `/local/controls` is Not found; the sign-in page is drawn in place under the banner; `handleUnauthorized` shows the sign-in page (keeping the persona) on 401 from `/access/session` and clears the persona when the session is still valid; the sign-out button ends the session; axe clean. Local `MockBanner` tests pass unchanged.
- **Build.** `vite build --mode hosted --outDir <tmp>/dist-hosted` succeeds, contains `TEST SITE`, the robots meta tag, and no inline `<script>` without `src`. `--mode hosted` into a folder not named `dist-hosted` fails. `--mode production` into `dist-hosted` fails. The existing production test (no sentinel, no `MOCK MODE`) passes unchanged.
- **Deploy files** (`backend/src/local/hosted/deployFiles.test.ts`, new). The DynamoDB tag in `deploy/railway/dynamodb.Dockerfile` equals the tag in `docker-compose.local.yml` and `.github/workflows/ci.yml`. The app image's Node major equals `.nvmrc`. `USER node` is present. The `CMD` matches `start:hosted`. `.dockerignore` lists `.env`, `.env.*`, `secrets.enc.env`, `.sops.yaml`, `docs` and `.local`. Both Railway files have `numReplicas: 1`; the app file has `healthcheckPath: /healthz`. No file under `deploy/` assigns a value to `HOSTED_USERS`, `HOSTED_SESSION_SECRET` or `LLM_API_KEY`.
- **Nothing else changes.** `npm run verify` passes. The local server still binds `127.0.0.1` and refuses other hosts (`backend/src/local/server.test.ts`). `npm run scan:sentinel` default folders are unchanged.

---

## 11. Tasks

Every task: test first; `npm run verify` passes; existing tests stay green; new files under `backend/src/local/**` or `frontend/src/platform/mock/**` export the sentinel; no real names, emails, keys or patient data.

| id | goal | owns files | acceptance criterion |
|---|---|---|---|
| **HT-1** | Provider selection by `LLM_API_KEY` for the local run and the evaluation scripts (the first task, so the PM can evaluate the new model locally) | `backend/src/adapters/openai/chatCompletionsWire.ts` (new), `backend/src/adapters/openai/OpenAiHipaaClient.ts` (extraction only), `backend/src/adapters/openai/OpenAiCompatibleClient.ts` (new), `backend/src/adapters/llm/llmProfile.ts` (new), `backend/src/adapters/llm/disabled.ts` (new), `backend/test/ai/openAiCompatibleClient.test.ts` (new), `backend/test/ai/llmProfile.test.ts` (new), `backend/test/ai/noRealKey.test.ts` (one added case), `backend/src/local/deps.ts`, `backend/src/local/deps.test.ts`, `backend/src/local/server.ts` (`main()` only), `backend/src/local/cli.ts`, `backend/scripts/reindex.ts`, `backend/src/ai/evals/{routing,checks,brief,summary,routingAdds}/cli.ts` and their `*Eval.test.ts`, `backend/scripts/ai-eval-{routing,checks,brief,summary,routing-adds}.ts` | §10 "Profile selection", "OpenAiCompatibleClient", "University client unchanged", "Network guard per profile" (local rows) and "Evaluation CLIs" all pass. `buildLocalRuntime` gains one option, `llm: { client, responseFormat, keyFound }`; when absent it behaves exactly as today. `npm run local` and `npm run local:reset` print the §2.1 line. Builders and QA never run a real evaluation. The builder may deliver it in two commits (adapter and local wiring, then evaluations). |
| P-1 | **PM only, before any hosted task starts:** paste `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` into `.env`; run `npm run local:reset` and the five evaluations with `--real-endpoint-yes`; record results in `docs/qa/EVAL-ai-real-runs.md` | `docs/qa/EVAL-ai-real-runs.md` | Each evaluation's pass or fail recorded with profile, host, model and response format. Only passing features may be switched on later. |
| HT-2 | Hosted settings and start-up refusals | `backend/src/local/hosted/config.ts` (new), `backend/src/local/hosted/config.test.ts` (new), `backend/src/adapters/secrets/processEnv.ts` (new), `backend/src/adapters/secrets/processEnv.test.ts` (new) (account parsing is in `gate/accounts.ts`, HT-3) | One passing test per §2.4 item; `loadHostedConfig` returns every setting typed; no message contains a value; without `LLM_API_KEY` the config says "AI off" and every `HOSTED_ITR_*` is effectively off. |
| HT-3 | Access gate and accounts (D-87) | `backend/src/local/hosted/gate/**` (new), `backend/src/local/hosted/hashPassword.ts` (new), root `package.json` (`hosted:hash-password`) | §10 "Gate" passes with a fake clock and a log spy. |
| HT-4 | Static serving and security headers | `backend/src/local/hosted/web/**` (new) | §10 "Static serving and headers" passes. |
| HT-5 | Hosted web build and hosted platform with the banner | `frontend/vite.config.ts`, `frontend/src/test/build.test.ts`, `frontend/src/platform/mock/hosted/**` (new), `frontend/src/platform/mock/MockBanner.tsx`, `frontend/src/platform/mock/MockAuthGate.tsx`, `frontend/package.json`, `eslint.config.js`, `.gitignore` (the hosted platform includes the sign-in page and sign-out button) | §10 "Banner" and "Build" pass; local banner and production build tests unchanged; no new CSS or SCSS file (Griffel only). |
| HT-6 | Hosted runtime and server: wiring, seeding, reset, daily cap | `backend/src/local/hosted/{server,runtime,startup,dailyCap}.ts` and their tests (new), `backend/src/local/server.ts` (export `createLocalRequestListener`, add `allowedHosts`), `backend/src/local/server.test.ts`, root `package.json` (`build:hosted`, `start:hosted`) | §10 "Hosted integration", "Seeding and reset" and the hosted rows of "Network guard per profile" pass. The start line follows §2.1. `backend/src/local/server.test.ts` still proves loopback-only for the local server. |
| HT-7 | Deployment files | `deploy/railway/app.Dockerfile`, `deploy/railway/dynamodb.Dockerfile`, `deploy/railway/app.railway.json`, `deploy/railway/dynamodb.railway.json`, `.dockerignore` (all new), `backend/src/local/hosted/deployFiles.test.ts` (new) | §10 "Deploy files" passes. |
| P-2 | **PM only:** create the Railway project (two services, two disks, variables from §8), deploy, and check by hand: health, sign-in (and the one-hour end), banner on the sign-in page, picker and pages, sample data present, a second deploy adds nothing, a changed reset stamp resets | none | A short note in `docs/qa/` with what was checked. Then the PM writes the tester guide. |

**Order and parallel work.**
- HT-1, then P-1. Nothing hosted starts before P-1 (the Director's "test local first").
- Then HT-2, HT-3, HT-4, HT-5 and HT-7 can run in parallel: their files do not overlap.
- HT-6 last among the builder tasks. It uses HT-1 to HT-4 and edits `backend/src/local/server.ts`, which HT-1 also edits, so it must not overlap HT-1.
- Then P-2.

---

## 12. Assumptions and open questions

### 12.1 Assumptions about Railway (not verified; check on the first deploy, P-2)

- A1. Each service gets a `PORT` variable and must listen on it.
- A2. Railway ends HTTPS at its edge. Requests reach the app over HTTP with `Host` set to the public domain.
- A3. Services in one project reach each other at `<service>.railway.internal`. In older projects this may be IPv6 only. DynamoDB Local (Java) is assumed to accept IPv6 on its default listener. If not, its start command needs `-Djava.net.preferIPv6Addresses=true`.
- A4. A disk is mounted at a chosen path, kept across redeploys, and may be owned by root.
- A5. A service deploys from the GitHub repository with a chosen Dockerfile and config file path. The config file field names in §8 follow Railway's documented config-file schema (railway.json) as far as known.
- A6. The health check calls the configured path, possibly with its own host name. That is why `/healthz` answers any host.
- A7. Changing a variable redeploys the service.
- A8. `RAILWAY_PUBLIC_DOMAIN` exists and `${{RAILWAY_PUBLIC_DOMAIN}}` can be used as a variable's value.
- A9. Railway's proxy sets `X-Real-IP` or `X-Forwarded-For`. If a client can fake it, the per-user-name and site-wide limits still hold.
- A10. One replica per service. The gate counters, the daily cap, the job queue and the test controls live in one process's memory.

### 12.2 Facts from the PM's probe (taken as confirmed)

- The chat path is `${LLM_BASE_URL}/v1/chat/completions`.
- `response_format` `json_schema` (strict) and `json_object`, and plain JSON by instruction, all return HTTP 200. `temperature: 0` is accepted.
- `usage` has `prompt_tokens` and `completion_tokens`.
- The reply carries a separate reasoning field; reasoning tokens count toward `completion_tokens`.
- About 2 s per call (for `openai-gpt-oss-120b`). Later, on the same service, the evaluation showed 12 to 16 s per call for that model and about 1 s for `openai-gpt-4o`.

### 12.3 Things the builder or PM must check (not decisions)

- B1. Whether `max_tokens` on this service caps reasoning and answer tokens together. The allowance (§7.4) is safe either way. The evaluations will show cut-offs as `invalid_output`.
- B2. Whether Fluent UI's run-time styles need `style-src 'unsafe-inline'` (assumed yes), and whether the PDF and Excel export work without `'unsafe-eval'`.
- B3. That `node --import tsx` resolves the workspace `.ts` exports inside the image the same way `tsx` does locally.
- B4. That the service's rate limits leave room for the evaluation runs.

### 12.4 Questions for the Director (asked one at a time; unanswered ones stay open)

- Q1. Test controls on the hosted site: off (recommended, §9)? Built as off. Still open as a question.
- Q2. **Answered by D-87.** The session lasts one hour from sign-in, then the person signs in again (`HOSTED_SESSION_MINUTES`, default 60). It is counted from sign-in, not from last use.
- Q3. Daily AI call cap: 300 calls a day? And will you set a spend limit on the AI account?
- Q4. `npm run local:secrets` replaces the whole `.env` file (`scripts/local-secrets.sh`), so it would delete pasted `LLM_*` lines. Recommendation: add the three `LLM_*` lines to the encrypted secrets file with your usual SOPS routine, so `local:secrets` writes them back. The other choice is to paste them again after each `local:secrets`.
- Q5. Keep the brand logo on a public test site that is not a University system?
- Q6. Hosted sample data: `frontDoor` (recommended; its AI features are behind switches with evaluations) or `classic` (more paths, but AI tasks with no evaluation on this model)?
- Q7. **Built, no D-number.** A "Sign out of the test site" button is in the hosted banner. The Director has not been asked whether it is wanted.
- Q8. If the key is removed after data was seeded with AI on, AI buttons show "not set up" until a reset (§7.7). Is that acceptable, or should removing the key always hide them (that needs an AI capability flag in `/api/me` and frontend changes)?
- Q9. Should local runs with `LLM_API_KEY` refuse `LOCAL_ITR_EMBED=on` (designed), rather than mixing two AI hosts in one run?
- Q11. **Open (from D-87).** One shared account, or one account per tester? The code supports both. `deploy/railway/README.md` says the Director has not decided.
- Q10. If the app cannot write to its disk because the disk is owned by root, which fix do you prefer: a Railway setting that runs the container as root (simplest, weaker), or a start step that changes the folder owner and then drops to the `node` user (one extra small task)?

### 12.5 Where the brief and the code differ

1. AI switches act only when data is seeded, not on every start (`bootstrapDefinitions` publishes only when nothing is published). Turning a feature on later needs a reset.
2. `backend/src/local/config.ts` rejects unknown values, but not unknown `LOCAL_*` names, and `LOCAL_SAMPLE_SETUP` is read in `backend/src/local/cli.ts`, outside `backend/src/local/config.ts`.
3. The Director's `LLM_API_KEY` rule changes local behaviour: with the key set, a local run calls a non-University host and the network guard allows that host instead of `us.api.openai.com`. This amends the base ARCH "Network boundary" and ARCH-local-mock §0 ("AI stays the real University endpoint") for runs where the developer sets the key. It also replaces the brief's "University is the only local profile unless chosen for an evaluation run".
4. `MockAuthGate` draws `MockBanner` directly, not `PlatformBanner`. Without the §5.2 change, the picker would show the local banner on the hosted site.
5. The API client clears the persona on every 401 (`frontend/src/services/api.ts`). An expired gate cookie would loop the visitor back to the picker. Hence `/access/session`.
6. `.gitignore` (`dist/`) and the ESLint ignores (`**/dist/**`) do not cover `dist-hosted`. HT-5 adds both.
7. The base ADR-5 layer 3 text names two `@platform` targets; hosted mode adds a third, `platform/mock/hosted`. Layer 5 (CDK refusal) is still unbuilt; when T33 builds it, it must refuse `HOSTED_*` and `LLM_*` as well.
8. `docker-compose.local.yml` runs DynamoDB Local as root. The hosted database image does the same, so only the app image is non-root.
9. The sample virus check labels say "local only". They will show as-is on the hosted site.
10. The routing-adds output cap (600 tokens) is too small for a reasoning model without an allowance (§7.4).

### 12.6 Known differences (code and this document, after the update)

1. **A start-up warning is not in the code.** §7.7 says the start line warns when AI tasks were seeded earlier but no key is set ("AI tasks are published but no key is set..."). `startLines` in `backend/src/local/hosted/config.ts` prints only "AI: off (LLM_API_KEY is not set)..." and, when a switch was asked for, "Ignored without a key: <names>." No code prints the warning. The behaviour it describes (buttons show, jobs fail with "not set up") was not checked either.
2. **`deploy/railway/README.md` still names the old model.** Its `LLM_MODEL` row says `openai-gpt-oss-120b`, and its `LLM_REASONING_ALLOWANCE_TOKENS` row describes a model that writes hidden working text. This document says `openai-gpt-4o`. The README is outside this change.
3. **`docs/requirements/REQ-innovation-intake-app.md` rows are older than this document.** D-83 still says one shared password and D-86 still names `openai-gpt-oss-120b`. D-87 replaces the first; no row records the model change. D-87 also still lists as open "whether the hour counts from sign-in or from the last activity"; the build counts from sign-in.
4. **Cookie and secret limits are tighter than the first draft said.** The code refuses `HOSTED_SESSION_SECRET` over 512 characters and `HOSTED_SESSION_MINUTES` outside 5 to 720. The draft had neither.
5. **Not checked in a browser or on Railway.** CSP with Fluent UI styles (B2), the PDF and Excel export without `'unsafe-eval'` (B2), and every Railway assumption (A1 to A10) are still unverified. The sample virus check labels (§12.5, item 9) were not re-read.
6. **Sections of the design that were not re-read against code in this update:** §7.3 (wire module and error mapping), §7.5 (prompts for `json_object`), §7.6 for the local rows, §7.8 (evaluation CLIs), §10 tests other than the gate, and §11 task ownership of files outside `backend/src/local/hosted/**` and `frontend/src/platform/mock/hosted/**`. Only their existence and the settings checks in `llmProfile.ts` and `OpenAiCompatibleClient.ts` were confirmed.
