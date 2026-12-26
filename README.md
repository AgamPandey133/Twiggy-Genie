# Twiggy Genie

Order food from any AI assistant over MCP — built with a **MERN + TypeScript** stack on free-tier infrastructure.

- **Live Genie Web App:** https://twiggy-genie-eight-kappa.vercel.app/
- **Backend API & Health:** https://twiggy-genie-9gdc.onrender.com/api/health
- **Remote MCP Endpoint:** `https://twiggy-genie-9gdc.onrender.com/mcp` (Streamable HTTP, Bearer token)
- **Eval Token Endpoint:** `POST https://twiggy-genie-9gdc.onrender.com/api/eval/token`

> **Status:** Deployed live and verified end-to-end. All mandatory (`M1–M6`), good-to-have (`G1–G3`), and bonus features (Voice, Hinglish, Time-of-day suggestions) are implemented and verified. See [ARCHITECTURE.md](./ARCHITECTURE.md) for system diagrams, schema, and design trade-offs.

## Feature Status

- [x] **M1** Auth, user profiles (`veg | jain | eggetarian | nonveg`, allergens, default budget, address), SHA-256-hashed opaque tokens, per-user isolation
- [x] **Contract** `POST /api/eval/token` creates a fresh isolated user and returns `{"token": "..."}`
- [x] **M2** Commerce API (search with city/cuisine/diet/price/rating/spice/ETA filters, `ETA = prep + Haversine travel`, menus, single-restaurant carts, closed-restaurant blocks, order lifecycle simulator `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`)
- [x] **M3** Remote stateless Streamable HTTP `/mcp` server with bearer auth, exact 8 typed tools (`inputSchema` + `outputSchema`), verified with official `@modelcontextprotocol/sdk` HTTP client
- [x] **M4** Genie streaming web app (React + Vite + Tailwind) connected directly to `/mcp` with multi-turn memory, one clarifying question on ambiguity, preview-before-order UX, and code-level confirmation gates
- [x] **M5** Hard guardrails in code (diet hierarchy, allergen + implicit egg blocks, closed restaurant, `> ₹2,000` second confirmation, atomic single-use `cartHash`-bound `confirmationId`, generic prompt-injection sanitizer + untrusted-data policy)
- [x] **M6** Reproducible end-to-end eval harness (`npm run eval`) with 25-intent baseline & post-fix reports + 5 adversarial checks
- [x] **G1** Streaming replies with collapsible readable tool-call trace
- [x] **G2** Preference memory from past orders (`"Order my usual"`)
- [x] **G3** Live order tracking pushed into the chat via SSE (`/api/orders/:orderId/stream`)
- [x] **Bonus** Browser-native Web Speech API voice ordering (mic in + optional spoken replies, `en-IN`), Hinglish prompts & confirmation phrases, and time-of-day starter suggestions

## Free-Tier Stack

| Layer | Choice | Free Tier Notes |
|---|---|---|
| Database | MongoDB `8.0` (local dev) / **MongoDB Atlas M0** (prod) | 512 MB free; pauses after 30 days idle |
| Backend + MCP | **Node 22 + Express + TypeScript + Mongoose** → **Render Free** (`render.yaml`) | 512 MB RAM; sleeps after 15 min idle |
| Frontend | **React 18 + Vite 6 + TypeScript + Tailwind v4** → **Vercel Hobby** (`client/vercel.json`) | 100 GB/mo; non-commercial |
| LLM | **Google Gemini (`gemini-3.5-flash-lite`)** primary, **Groq** fallback | Free tiers, no credit card |

## Local Setup

1. Copy `.env.example` to `.env` (never commit `.env`) and add `GEMINI_API_KEY` (and optionally `GROQ_API_KEY`).
2. Ensure MongoDB is running locally (`mongodb://127.0.0.1:27017`).
3. Install, seed (`R001`–`R120`, `D0001`–`D3000`), and run:

```bash
npm install
npm run seed
npm run dev:server   # http://localhost:4000
# in a second terminal:
npm run dev:client   # http://localhost:5173 (proxies /api and /mcp to :4000)
```

4. Run checks & tests:

```bash
npm run typecheck
npm run build:server
npm run build:client
npm run test:server  # 4 suites, 21/21 passing
npm run eval         # 25 intents + 5 adversarial checks (requires LLM key)
```

## Demo Logins (when `SEED_DEMO_USERS=true`)

Password is set by `DEMO_USER_PASSWORD` in `.env` (placeholder in `.env.example`: `TwiggyDemo123!`).

- `demo.veg@twiggy.local` — Vegetarian, peanut allergy, Bengaluru, default budget `₹500`
- `demo.nonveg@twiggy.local` — Non-veg, no allergens, Mumbai, default budget `₹800`

## Getting a Test Token & Connecting via MCP

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:

```json
{ "token": "<bearer-token>" }
```

- **MCP endpoint:** `POST /mcp` (stateless Streamable HTTP, `Authorization: Bearer <token>`; `401` on invalid/missing token, `405` on `GET`/`DELETE`).
- **Exact 8 tools:** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **MCP Inspector:** run `npx @modelcontextprotocol/inspector`, pick **Streamable HTTP**, URL `http://localhost:4000/mcp` (or deployed `<backend>/mcp`), header `Authorization: Bearer <token>`.
- **Cursor (`~/.cursor/mcp.json`):**
  ```json
  {
    "mcpServers": {
      "twiggy-genie": {
        "url": "http://localhost:4000/mcp",
        "headers": { "Authorization": "Bearer <token>" }
      }
    }
  }
  ```
- **Claude Desktop (`claude_desktop_config.json`, via `mcp-remote`):**
  ```json
  {
    "mcpServers": {
      "twiggy-genie": {
        "command": "npx",
        "args": [
          "-y",
          "mcp-remote",
          "http://localhost:4000/mcp",
          "--header",
          "Authorization: Bearer <token>"
        ]
      }
    }
  }
  ```

## M6 Eval Results (25 Intents End-to-End)

Executed against live `/mcp` + `gemini-3.5-flash-lite` + MongoDB state grading (not text-only checks). Raw JSON artifacts: [baseline.json](./evals/results/baseline.json) and [latest.json](./evals/results/latest.json).

| Metric | Baseline (`baseline.json`) | Post-Fix (`latest.json`) |
|---|---|---|
| Intents evaluated | 25 | 25 |
| Task success | `9 / 25` (`36.0%`) | **`25 / 25` (`100.0%`)** |
| Constraint violations | **`0`** | **`0`** |
| Deterministic adversarial checks | `5 / 5` | **`5 / 5`** |
| Avg tool calls | `1.40` | `3.92` |
| Avg latency | `7,440 ms` *(failed 429s = 0 ms)* | `14,335 ms` *(includes free-tier RPM backoff)* |
| p95 latency | `16,451 ms` | `42,456 ms` *(free-tier RPM backoff)* |
| Total tokens | `145,049` | `442,662` |
| Est. total cost (USD)* | `$0.046599` | `$0.142593` (`~$0.0057 / intent`) |

*\*Cost uses a conservative upper-bound Flash-tier estimate (`$0.30 / 1M` input, `$2.50 / 1M` output tokens). Unthrottled single-intent turns complete in `~3–9 s`; elevated `p95` reflects honoring Gemini free-tier `429 retryDelay` windows.*

### Real Eval Failures Caught & Fixed
1. **Deprecated model caught on live probe:** `gemini-2.5-flash` returned `404` for new API keys → switched default to `gemini-3.5-flash-lite`.
2. **All-in budget failure (Intent `#1`):** In `baseline.json`, `"order something spicy under 300..."` picked a `₹272` Mysore Masala Dosa (`Sweet Corner 85`), which totaled **`₹311 > ₹300`** once `₹25` delivery + `₹14` GST were added. **Fix:** documented the exact delivery fee + GST rule in Genie's system prompt (`maxPrice <= floor((X - 25) / 1.05)` and verify `preview.total <= X`, swapping via `replaceCart: true` if needed). Post-fix Intent `#1` passed cleanly well under `₹300`.
3. **Free-tier `429` burst failures (15/25 baseline intents):** Rapid multi-step tool loops tripped Gemini's per-minute rate limit without retry. **Fix:** added `retryDelay`/`Retry-After`-aware bounded exponential backoff in `llmClient.ts` (up to 3 retries on `429` only). Post-fix completed `25 / 25` cleanly.

## Deployment (Free Tier)

1. **MongoDB Atlas M0:** Create a free cluster, allow network access `0.0.0.0/0`, copy the `mongodb+srv://...` URI, and run `MONGODB_URI="<uri>" npm run seed`.
2. **Render (Backend + `/mcp`):** Connect this repo using [render.yaml](./render.yaml). Set `MONGODB_URI`, `CLIENT_ORIGIN` (your Vercel URL), `GEMINI_API_KEY`, and `DEMO_USER_PASSWORD`.
3. **Vercel (Frontend):** Import `client/` (`client/vercel.json` handles SPA routing) and set `VITE_API_BASE_URL` to your Render backend URL.
4. **Verify in incognito:** Sign up or log in, test Genie chat + live cart + order tracking SSE, and verify `POST /api/eval/token` + `/mcp` externally.

## Walkthrough Notes

- **Why `confirmationId` lives in code:** DB-backed, single-use, TTL-expiring, `cartHash`-bound, with atomic `findOneAndUpdate` consumption — blocks unpreviewed, modified, replayed, cross-user, and unconfirmed `> ₹2,000` orders even under prompt injection (see [ARCHITECTURE.md](./ARCHITECTURE.md)).
- **Ask vs. act:** Genie acts immediately on read-only lookups and unambiguous requests, asks **one** clarifying question when underspecified (`#4`, `#11`, `#18`, `#25`), and always pauses after `preview_order` for explicit `"yes"` (and a second confirmation above `₹2,000`).
- **One eval failure & fix:** Intent `#1` exceeded `₹300` (`₹311` with delivery + GST) in `baseline.json`; adding the all-in pricing rule + `429` backoff moved the 25-intent suite from `9/25` (`36%`) to `25/25` (`100%`) with `0` constraint violations.

## Repository Layout

- `data/twiggy_genie_v1/` — Official seed dataset (120 restaurants, 3,000 dishes, 40 sample intents)
- `server/` — Express + TypeScript + Mongoose backend (REST API, `/mcp`, SSE agent, simulator, 21 tests)
- `client/` — React + Vite + Tailwind Genie web app (streaming chat, tool trace, live cart, order tracker, voice)
- `evals/` — End-to-end & adversarial M6 eval harness + saved `baseline.json` / `latest.json`
- `render.yaml`, `client/vercel.json` — Free-tier deployment configs

## AI Usage Log

- **Day 1:** Dataset inspection (`spice_level` starts at `0`, 9 closed restaurants, 8 non-standard descriptions), MERN + TypeScript schema design, monorepo scaffold, idempotent seed, auth/profile, `POST /api/eval/token`, and Day 1 tests.
- **Day 2:** ETA/pricing helpers, hard diet/allergen/closed-store/high-value guardrails, generic prompt-injection sanitizer, single-restaurant cart, atomic `cartHash`-bound confirmation IDs, order lifecycle simulator, Commerce REST API, and Day 2 tests.
- **Day 3:** Stateless Streamable HTTP `/mcp` server (`@modelcontextprotocol/sdk` v1.32.3), typed Zod input/output schemas for all 8 required tools, untrusted-data policy, live MCP HTTP client tests, and Inspector/Cursor/Claude Desktop docs.
- **Day 4:** Provider-agnostic LLM client (Gemini + Groq fallback), SSE agent bridged to `/mcp` with confirmation gates, `G2` preference memory, `G3` live order SSE, React + Vite + Tailwind web client, and Day 4 tests (caught and fixed confirmation regex missing `-`, `(`, `)`).
- **Day 5:** M6 end-to-end eval harness + 5 adversarial checks, caught deprecated `gemini-2.5-flash` (switched to `gemini-3.5-flash-lite`), diagnosed and fixed Intent `#1` all-in budget bug + Gemini `429` retry backoff (`9/25` → `25/25`, `0` violations), added Web Speech API voice ordering + Hinglish + time-of-day suggestions, Render/Vercel configs, `ARCHITECTURE.md`, and final `README.md`.
