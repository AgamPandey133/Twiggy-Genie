# Twiggy Genie

Order food from any AI assistant over MCP — built with a **MERN + TypeScript** stack on free-tier infrastructure.

> **Build Progress:** Day 1 complete (foundation, dataset, Mongoose models, idempotent seed, auth/profile, and `POST /api/eval/token`). Commerce API & guardrails (Day 2), `/mcp` server (Day 3), Genie web app (Day 4), and evals/deployment (Day 5) follow.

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
- [ ] **M2** Commerce API (search, filters, ETA, menus, carts, order lifecycle simulator)
- [ ] **M3** Remote Streamable HTTP `/mcp` server (8 required tools)
- [ ] **M4** Genie streaming web agent (React + SSE)
- [ ] **M5** Hard guardrails in code (diet, allergen, closed restaurant, `> ₹2,000`, prompt injection defense)
- [ ] **M6** End-to-end eval harness & results

## Local Setup (Day 1)

1. Copy `.env.example` to `.env` (never commit `.env`).
2. Ensure MongoDB is running locally (`mongodb://127.0.0.1:27017`).
3. Install dependencies, seed, and start:

```bash
npm install
npm run seed
npm run dev:server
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

## AI Usage Log

- **Day 1:** Used AI assistant to inspect dataset quirks (`spice_level` starts at `0`, 9 closed restaurants, 8 non-standard descriptions including prompt injections), design the free-tier MERN + TypeScript schema, scaffold the monorepo, and write Day 1 auth/profile/eval-token routes and tests.
