# Twiggy Genie

Order food from any AI assistant over MCP — built with a **MERN + TypeScript** stack on free-tier infrastructure.

> **Build Progress:** Day 4 complete (Genie streaming agent bridged to `/mcp`, React + Vite + Tailwind web app, collapsible tool-call trace, live cart panel, order preview confirmation UX, past-order preference memory, live SSE order tracking, and **21/21 tests passing**). Evals, deployment, and `ARCHITECTURE.md` (Day 5) follow.

## Free-Tier Stack

| Layer | Choice | Free Tier |
|---|---|---|
| Database | MongoDB 8.0 (local dev) / MongoDB Atlas M0 (prod) | 512 MB, no card |
| Backend + MCP | Node.js 22, Express, TypeScript, Mongoose (Render Web Service) | 512 MB RAM, sleeps after 15m idle |
| Frontend | React, Vite, TypeScript, Tailwind CSS (Vercel Hobby) | 100 GB/mo, non-commercial |
| LLM (Day 4) | Google Gemini API (AI Studio) with Groq fallback | Free tier, no card |

## Feature Status

- [x] **M1** Auth, user profiles (`veg | jain | eggetarian | nonveg`, allergens, budget, address), per-user token isolation
- [x] **Contract** `POST /api/eval/token` creates an isolated user and returns `{"token": "..."}`
- [x] Dataset seeded with original IDs (`R001`–`R120`, `D0001`–`D3000`)
- [x] **M2** Commerce API (search, filters, ETA = prep + Haversine travel, menus, single-restaurant carts, order lifecycle simulator `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, closed-restaurant rules)
- [x] **M3** Remote Streamable HTTP `/mcp` server (stateless per-request, bearer auth, exact 8 typed tools with `inputSchema` & `outputSchema`, verified via official `@modelcontextprotocol/sdk` HTTP client)
- [x] **M4** Genie streaming web agent (React + Vite + Tailwind + SSE) connected directly to `/mcp` with multi-turn memory, clarifying questions, preview-before-order UX, and code-level confirmation gates
- [x] **M5** Hard guardrails in code (diet hierarchy, allergen blocks incl. egg defense-in-depth, closed restaurant, `> ₹2,000` second confirmation, atomic single-use `cartHash`-bound confirmation IDs, generic prompt-injection sanitizer)
- [ ] **M6** End-to-end eval harness & results
- [x] **G1** Streaming replies with collapsible readable tool-call trace
- [x] **G2** Preference memory from past orders (`"your usual?"`)
- [x] **G3** Live order tracking pushed into the chat via SSE (`/api/orders/:orderId/stream`)

## Commerce API Endpoints (Day 2)

All require `Authorization: Bearer <token>`.

- `GET /api/restaurants` — filters: `city`, `cuisine`, `query`, `diet`, `excludeAllergens`, `maxPrice`, `minRating`, `minSpice`, `maxSpice`, `maxEta`, `openOnly`, `sortBy` (`rating | eta | price`), `limit`
- `GET /api/restaurants/:id` — sanitized details + ETA breakdown
- `GET /api/restaurants/:id/menu` — dishes annotated with `safeForUser` & `blockedReasons`
- `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:dishId`, `DELETE /api/cart/items/:dishId`, `DELETE /api/cart`
- `POST /api/orders/preview` — validates live DB prices/guardrails, returns `confirmationId`, `expiresAt`, `requiresHighValueConfirm`
- `POST /api/orders` — requires valid, unexpired, unused, `cartHash`-matching `confirmationId` (and `confirmHighValue: true` above `₹2,000`)
- `GET /api/orders`, `GET /api/orders/:orderId`, `POST /api/orders/:orderId/cancel` (allowed only in `PLACED`/`ACCEPTED`)

### Pricing & ETA Defaults

- **Delivery ETA:** `prepMinutes + max(5, round(distanceKm * 4))` (Haversine distance at ~15 km/h urban speed).
- **Pricing:** `deliveryFee = subtotal >= ₹499 ? ₹0 : ₹25`, `tax = round(subtotal * 0.05)`, `total = subtotal + deliveryFee + tax`.

## Local Setup (Day 1)

1. Copy `.env.example` to `.env` (never commit `.env`).
2. Ensure MongoDB is running locally (`mongodb://127.0.0.1:27017`).
3. Install dependencies, seed, and start:

```bash
npm install
npm run seed
npm run dev:server
# in a second terminal:
npm run dev:client   # http://localhost:5173 (proxies /api and /mcp to :4000)
```

4. Run tests:

```bash
npm run test:server
```

## Getting a Test Token

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:

```json
{ "token": "<bearer-token>" }
```

## Demo Logins (when `SEED_DEMO_USERS=true`)

Password is set via `DEMO_USER_PASSWORD` in `.env` (default in `.env.example`: `TwiggyDemo123!`).

- `demo.veg@twiggy.local` — Vegetarian, peanut allergy, Bengaluru, budget ₹500
- `demo.nonveg@twiggy.local` — Non-veg, no allergens, Mumbai, budget ₹800

## Repository Layout

- `data/twiggy_genie_v1/` — Official seed dataset (120 restaurants, 3,000 dishes, 40 sample intents)
- `server/` — Express + TypeScript + Mongoose backend (REST API, `/mcp` on Day 3)
- `client/` — React + Vite Genie web app (Day 4)
- `evals/` — End-to-end eval runner (Day 5)

## Remote MCP Server (`/mcp`)

- **Endpoint:** `POST /mcp` (stateless Streamable HTTP, `Authorization: Bearer <token>` required; returns `401` if missing/invalid, `405` on `GET`/`DELETE`).
- **Tools (exact names):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- Every tool validates both `inputSchema` and `outputSchema` via Zod and delegates straight to the shared Day 2 services/guardrails bound to the authenticated user.
- `search_restaurants` and `get_menu` sanitize descriptions and include an explicit `dataPolicy` noting that catalog text is untrusted data.

### Connect From a Real MCP Client

1. Grab a bearer token via `POST /api/eval/token` (see above).
2. **MCP Inspector:**
   ```bash
   npx @modelcontextprotocol/inspector
   ```
   Choose **Streamable HTTP**, URL `http://localhost:4000/mcp` (or your deployed URL + `/mcp`), and add header `Authorization: Bearer <token>`.
3. **Cursor (`~/.cursor/mcp.json` or `.cursor/mcp.json`):**
   ```json
   {
     "mcpServers": {
       "twiggy-genie": {
         "url": "http://localhost:4000/mcp",
         "headers": {
           "Authorization": "Bearer <token>"
         }
       }
     }
   }
   ```
4. **Claude Desktop (`claude_desktop_config.json`, via `mcp-remote`):**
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

## AI Usage Log

- **Day 1:** Used AI assistant to inspect dataset quirks (`spice_level` starts at `0`, 9 closed restaurants, 8 non-standard descriptions including prompt injections), design the free-tier MERN + TypeScript schema, scaffold the monorepo, and write Day 1 auth/profile/eval-token routes and tests.
- **Day 2:** Used AI assistant to implement ETA/pricing helpers, code-level diet/allergen/closed-restaurant/high-value guardrails, generic prompt-injection sanitization verified against all 8 flagged restaurant descriptions, single-restaurant cart service, atomic `cartHash`-bound confirmation IDs, order lifecycle simulator (`PLACED → DELIVERED`), Commerce REST routes, and Day 2 integration tests.
- **Day 3:** Used AI assistant to implement the stateless Streamable HTTP `/mcp` server using `@modelcontextprotocol/sdk` v1.32.3, typed Zod input/output schemas for all 8 required tools, untrusted-data policy notices, real MCP HTTP client integration tests, and MCP Inspector / Cursor / Claude Desktop connection docs.
- **Day 4:** Used AI assistant to build the provider-agnostic LLM client (Gemini 2.5 Flash primary, Groq fallback), Genie SSE agent bridged directly to `/mcp` with code-level confirmation gates, past-order preference memory (`G2`), live order tracking SSE (`G3`), the React + Vite + Tailwind web client (streaming chat, collapsible tool trace, live cart, preview/order cards, profile & orders modals), and Day 4 integration tests (which caught and fixed an overly strict regex on hyphen/parenthesis characters in confirmation replies).
