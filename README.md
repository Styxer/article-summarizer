# Article Summarizer

Paste a URL → the server fetches the page, an LLM summarizes it, and the result is stored in Supabase Postgres. The page lists every saved summary straight from the database, so they survive a refresh.

**Live:** https://article-summarizer-sooty.vercel.app

## Stack

| Piece | What it does |
|---|---|
| Next.js 16 (App Router) on Vercel | UI + a server route handler (`POST /api/summarize`) |
| Vercel AI Gateway → `google/gemini-2.5-flash-lite` | The summarization call, made with the AI SDK (`generateText`). The model is an env var (`SUMMARY_MODEL`), so swapping providers is a config change. |
| Supabase Postgres | `public.summaries` table, RLS on |

## Architecture

```
Browser                    Vercel (Node function)                         External
───────                    ──────────────────────                         ────────
page.tsx (server comp.) ──► supabase.from('summaries').select()  ───────► Supabase Postgres
                                                                            ▲
SummarizeForm (client) ──POST /api/summarize {url}                          │
                           1. validate URL + SSRF guard (DNS → no private IPs)
                           2. fetch page (10s timeout, 2 MB cap) ─────────► the article's site
                           3. strip HTML → text (≤40k chars)
                           4. generateText() via AI Gateway ──────────────► Gemini 2.5 Flash Lite
                           5. insert {url, title, summary, model} ─────────┘
                        ◄── 201 + row  → router.refresh() re-renders the list
```

- **Where state lives:** only in Supabase. The functions are stateless; the client holds nothing but the input box.
- **Server vs client:** the client component just POSTs a URL to our own route and refreshes. Fetching, the LLM call and every DB read and write run on the server.
- **Secrets:** `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are server-only env vars (no `NEXT_PUBLIC_` prefix), so they are never shipped to the browser. The LLM call authenticates to AI Gateway with the deployment's OIDC token, so there's no LLM key at all. The publishable key is further limited by RLS to `SELECT` + `INSERT` on `summaries` (no update or delete).

## How it was set up (MCP from Claude)

Everything was provisioned through MCP servers from a Claude session, with no dashboard clicking:

- **Supabase MCP:** `create_project` (eu-central-1) → `apply_migration` (table, check constraints, index, RLS policies) → `get_project_url` / `get_publishable_keys` for the env vars.
- **Vercel MCP:** `list_ai_gateway_models` to pick the model (free-tier eligible) → `create_project` with env vars and public access → `create_deployment` (source uploaded directly) → `get_deployment` / `get_runtime_logs` to watch the build and debug the first request.

Schema: [`supabase/migrations/0001_create_summaries.sql`](supabase/migrations/0001_create_summaries.sql)

## At 100x the traffic

- **Go async:** the request currently holds a function open for fetch + LLM (~5–15 s). At scale I'd write a `pending` row, push a job to a queue (Supabase Queues / Vercel Queues), and have workers fill in the summary, with the UI polling or subscribing via Supabase Realtime.
- **Cache by URL:** normalize the URL and add a unique index, so repeat URLs return the stored summary with no fetch and no LLM cost.
- **Protect the endpoint:** rate-limit per IP (Upstash/Vercel WAF), add BotID, and set an AI Gateway budget. Right now anyone can spend tokens.
- **DB:** paginate the list (cursor on `created_at`) instead of `limit 100`, and use the Supavisor pooler for connection limits. (Function and DB are already co-located: fra1 ↔ eu-central-1.)
- **Writes:** move inserts to a service-role key or a `security definer` RPC so the public key becomes read-only.
- **Observability:** structured logs + PostHog events for each step (fetch failed / LLM latency / tokens) to see where it breaks and what it costs.

## Run locally

```bash
cp .env.example .env.local   # fill in Supabase values; `vercel env pull` also gets an AI Gateway token
npm install
npm run dev
```
