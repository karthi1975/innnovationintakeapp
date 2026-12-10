# V0: the University of Utah HIPAA OpenAI endpoint

Recorded 2026-12-10, from `npm run ai:verify` (one run, no retries).

## What was sent

Three requests to `https://us.api.openai.com/v1`, authenticated with the key from `.env` (`OPEN_AI_API_KEY`). The prompt was synthetic and generic: "Return a JSON object with a field named ok set to true." No personal, patient or project data. The script prints only statuses, availability, token counts and latency. It never prints the key, response headers or response text.

| # | Request | What it checks |
|---|---|---|
| a | `GET /models/gpt-4o` | The key is accepted, and `gpt-4o` is available to it |
| b | `POST /chat/completions`, `response_format: json_schema`, `strict: true` | Structured output with a schema |
| c | `POST /chat/completions`, `response_format: json_object` | The fallback |

## Result

| # | HTTP status | Worked | Tokens in / out | Latency |
|---|---|---|---|---|
| a | 200 | `gpt-4o` is available | n/a | 1394 ms |
| b | 200 | yes | 48 / 5 | 1857 ms |
| c | 200 | yes | 20 / 8 | 1149 ms |

## Decision

- **Model:** `gpt-4o` (the default; configurable with `OPENAI_MODEL`).
- **`OPENAI_RESPONSE_FORMAT` default: `json_schema`** (ADR-8, option A). `json_object` also works and stays available by configuration, never by a silent switch at run time. Server-side shape validation and quote checks run in both modes.
- The adapter refuses any base URL other than the exact pinned one, including an `OPENAI_BASE_URL` override, and follows no redirects.

## Re-running

```
npm run local:secrets   # once: decrypts secrets.enc.env to .env, prints the names only
npm run ai:verify       # at most three requests; exits non-zero if neither mode works
```

If the key is missing the script says so and sends nothing. If the key or model is refused (401, 403, 404) it stops after the first request and prints the status and the error `type` only.
