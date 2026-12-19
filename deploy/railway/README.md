# Hosted test site on Railway

This folder holds the files that put the mock build on Railway for a few testers (ARCH-hosted-test, decisions D-82 to D-87). It is a **test site**: made-up data only, behind a sign-in page. It is not the production system and never touches AWS.

Nothing in this folder holds a secret. Real values are typed only into Railway.

Everything about Railway below is written from its documentation and has **not been checked on a real deploy**. Points marked "not verified" are checked on the first deploy.

## What you need

- A Railway account on a plan that allows two volumes. The free plan allows one volume, so use a verified Trial or Hobby plan (not verified beyond the documentation).
- The GitHub repository of this project.
- Three secrets: `HOSTED_USERS` (sign-in accounts), `HOSTED_SESSION_SECRET` (cookie secret) and `LLM_API_KEY` (AI key). Sections "Creating accounts" and "Creating the session secret" show how to make the first two.

## The two services

| Service name | Dockerfile | Volume (mount path) | Public domain |
|---|---|---|---|
| `app` | `/deploy/railway/app.Dockerfile` | one volume at `/data` (uploaded files) | yes (Railway generates one) |
| `dynamodb` | `/deploy/railway/dynamodb.Dockerfile` | one volume at `/home/dynamodblocal/data` (the whole database) | **none** |

- The database service must be named exactly `dynamodb`. The app reaches it at `http://dynamodb.railway.internal:8000`.
- Both services run one replica (the default). The sign-in counters, the daily AI count and the job queue live in the memory of one process, and volumes prevent more replicas.
- Without the database volume, every redeploy starts with an empty table and loads the sample data again. Without the app volume, uploaded files are lost on a redeploy (their records stay and downloads say "not found").
- A redeploy of a service with a volume has a short outage.

## Steps in the dashboard

1. In Railway, create a new project.
2. Add a service from the GitHub repository and name it `dynamodb`.
3. In `dynamodb`, add the variable `RAILWAY_DOCKERFILE_PATH` with the value `/deploy/railway/dynamodb.Dockerfile`.
4. In `dynamodb`, add a volume mounted at `/home/dynamodblocal/data`.
5. Do not create a public domain for `dynamodb`.
6. Add a second service from the same repository and name it `app`.
7. In `app`, add the variable `RAILWAY_DOCKERFILE_PATH` with the value `/deploy/railway/app.Dockerfile`.
8. In `app`, add a volume mounted at `/data`.
9. In `app`, add the variable `RAILWAY_RUN_UID` with the value `0`. This means the test site's server process runs as root inside its own container, so it can write uploads to the volume.
10. In the settings of `app`, set the health check path to `/healthz` and the health check timeout to `300` seconds.
11. In `app`, add the variables from the table below. Add the three secret ones last. Never paste them into a chat, a ticket or a commit.
12. In `app`, generate a public domain.
13. Press Deploy on `dynamodb`. A variable change is staged until you press Deploy.
14. Press Deploy on `app`. It waits up to 2 minutes for the database. Railway shows it as healthy once `/healthz` answers, which happens after the sample data is loaded.
15. Open the public address. You should see the sign-in page with the TEST SITE banner. Sign in, pick a person, and check that the sample data is there.

Railway's health check calls `/healthz` with the host `healthcheck.railway.app`. `/healthz` answers any host, so this works.

The Dockerfile keeps `USER node`. Setting `RAILWAY_RUN_UID=0` is what lets the process write to the volume, because volumes are mounted as root.

## Variables (all on the `app` service)

The `dynamodb` service has no variables.

| Variable | Example | Secret? | What it does |
|---|---|---|---|
| `HOSTED_TEST_MODE` | `on` | no | The explicit switch. Only `on` is accepted; without it the server refuses to start. It is deliberately not in the Dockerfile. |
| `PORT` | set by Railway | no | The port to listen on. Do not set it yourself. |
| `HOSTED_PUBLIC_DOMAIN` | `${{RAILWAY_PUBLIC_DOMAIN}}` (for example `intake-test.up.railway.app`) | no | The only host name the site answers to. `/healthz` answers any host. `${{RAILWAY_PUBLIC_DOMAIN}}` is a documented Railway reference variable. |
| `HOSTED_USERS` | `tester-one:scrypt$...` entries, comma separated, made with `npm run hosted:hash-password -- <username>` | **yes** | The sign-in accounts. Salted hashes only. The server refuses to start without at least one account. |
| `HOSTED_SESSION_SECRET` | random text, at least 32 characters (from `openssl rand -base64 48`) | **yes** | Signs the sign-in cookie. Changing it signs everyone out. |
| `HOSTED_SESSION_MINUTES` | `60` | no | How long a sign-in lasts. Default 60. The person then signs in again. |
| `HOSTED_DYNAMODB_ENDPOINT` | `http://dynamodb.railway.internal:8000` | no | Where the database is. The service must be named exactly `dynamodb`. Keep the port. Railway's private network is IPv4 and IPv6 in environments created after 16 October 2025, and IPv6 only in older ones. If the database does not answer, the start command of `dynamodb` may need `-Djava.net.preferIPv6Addresses=true` (not verified). |
| `HOSTED_DATA_DIR` | `/data` | no | Where the `app` volume is mounted. Uploaded files go to `blobs` inside it. |
| `HOSTED_SEED_PROFILE` | `frontDoor` | no | Which sample data to load on an empty table: `frontDoor` or `classic`. |
| `HOSTED_RESET_STAMP` | `2026-12-18-1` | no | Change it to wipe the table and uploaded files and load the sample data again. A changed variable takes effect when you press Deploy. |
| `HOSTED_AI_DAILY_CAP` | `300` | no | Most AI calls per day (UTC). Past it, people see the "busy" message. Also set a spend limit on the AI account. |
| `HOSTED_ITR_AI` | `off` | no | AI feature switch. Keep `off`: not evaluated. The AI switches take effect only when data is loaded, so changing one needs a reset. All are treated as off when `LLM_API_KEY` is missing. |
| `HOSTED_ITR_CHECKS_AI` | `off` | no | Keep `off`: not evaluated. Must not be on together with `HOSTED_ITR_AI`. |
| `HOSTED_ITR_BRIEF` | `on` | no | Recommended `on`: it passed evaluation on `openai-gpt-4o`. |
| `HOSTED_ITR_INSIGHTS` | `on` | no | Recommended `on`: it passed evaluation on `openai-gpt-4o`. |
| `HOSTED_ITR_ROUTING_AI` | `on` | no | Recommended `on`: it passed evaluation on `openai-gpt-4o`. Must not be on together with `HOSTED_ITR_AI`. |
| `LLM_PROVIDER` | `openaiCompatible` | no | Optional. The only accepted value today. |
| `LLM_BASE_URL` | `https://inference.do-ai.run` | no | The AI service. No `/v1` at the end. The University endpoint is refused. |
| `LLM_MODEL` | `openai-gpt-4o` | no | The model name. |
| `LLM_RESPONSE_FORMAT` | `json_schema` | no | How answers are requested. |
| `LLM_REASONING_ALLOWANCE_TOKENS` | `4096` | no | Extra output tokens for a model that writes hidden working text. |
| `LLM_API_KEY` | (enter in Railway only) | **yes** | The AI service key. Without it the site still starts, with every AI feature off. |

The server also refuses to start if it finds any `LOCAL_*` variable, any University setting, a `.env` file in the container, or an unknown `HOSTED_*` or `LLM_*` name (this catches typos). The message names the setting and never prints a value.

## Creating accounts

1. On the developer's machine, run `npm run hosted:hash-password -- <username>`, for example `npm run hosted:hash-password -- tester-one`.
2. It asks for the password without showing it and prints one line of the form `<username>:scrypt$...`.
3. Paste the printed line into `HOSTED_USERS`.
4. For several accounts, put the entries one after another, separated by commas.

The password itself is never stored anywhere, only its salted hash.

## Creating the session secret

Run `openssl rand -base64 48` on your machine. Use the output as `HOSTED_SESSION_SECRET`.

## Command line alternative (not verified as a whole)

Each command below is in Railway's documentation. The combination has not been tried.

1. `brew install railway`
2. `railway login`
3. `railway init` for a new project, or `railway link` for an existing one.
4. `railway variable set NAME=value -s app --skip-deploys` for each plain variable. Without `--skip-deploys`, the command deploys.
5. For a secret, pipe the value in so it is not echoed: `railway variable set NAME -s app --stdin`.
6. `railway volume add --mount-path /data` (choose the service first).
7. `railway domain` to generate the public domain.
8. `railway logs`, or `railway logs --build` for the build.

## Optional: config files (not verified)

`app.railway.json` and `dynamodb.railway.json` in this folder describe the same settings. Railway may not accept JSON config-as-code for new services, so the steps above do not depend on them. To try them, set a custom config path in each service, as an absolute path from the repository root: `/deploy/railway/app.railway.json` and `/deploy/railway/dynamodb.railway.json`.

## Resetting the sample data

Change `HOSTED_RESET_STAMP` to any new short text, then press Deploy. The reset happens once.

## Turning AI off

Remove `LLM_API_KEY` and deploy. The site still starts, with every AI feature off.

## Not verified

- That a verified Trial or Hobby plan allows two volumes.
- That Railway accepts the custom config path for the two JSON files.
- That `RAILWAY_RUN_UID=0` lets the app write to `/data` (documented, not tried).
- That the private name `dynamodb.railway.internal:8000` answers. If it does not, try the Java IPv6 flag in the note on `HOSTED_DYNAMODB_ENDPOINT`.
- That Railway's proxy sets `X-Real-IP` or `X-Forwarded-For`. If it did not, the per-visitor sign-in limit would count everyone together; the whole-site limit still holds.
- That the `dynamodb` image keeps working with `USER root` and the same command as `docker-compose.local.yml`, with `-sharedDb` keeping the data on the volume.
- The command line combination above.

## Troubleshooting

- **The sign-in page loads but sign-in fails.** The sign-in cookie needs HTTPS. Open the Railway address with `https://`.
- **403 on every page.** `HOSTED_PUBLIC_DOMAIN` does not match the address in the browser. Set it to `${{RAILWAY_PUBLIC_DOMAIN}}` or to the exact host name.
- **The site will not start.** Read the first line of the log (`railway logs` or the deploy log). It names the setting.
- **Uploads fail.** The volume permission is wrong. Check that `RAILWAY_RUN_UID` is `0` on `app`, then deploy again.

## What a redeploy loses

Always: anything in memory, meaning AI jobs in flight (press Retry), the sign-in counters, the daily AI count, and open download links (reload the page). Sign-in cookies survive, because the secret is a setting.
