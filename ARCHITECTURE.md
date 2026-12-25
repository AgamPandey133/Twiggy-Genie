# Twiggy Genie — Architecture

Twiggy Genie exposes a single TypeScript commerce domain across three surfaces: REST APIs for the React web app, a remote stateless Streamable HTTP MCP server (`/mcp`) for external assistants (Claude Desktop, Cursor, MCP Inspector), and Genie's own streaming web agent (`/api/chat`).

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        Web["Genie Web App (React + Vite + Tailwind)"]
        Ext["External MCP Clients (Claude / Cursor / Inspector)"]
        Eval["M6 Eval Harness (evals/run-evals.ts)"]
    end

    subgraph Server["Express + TypeScript Server"]
        Auth["Auth & Profile (/api/auth, /api/profile, /api/eval/token)"]
        Rest["Commerce REST API (/api/restaurants, /api/cart, /api/orders)"]
        Chat["Streaming Agent SSE (/api/chat, /api/chat/preferences)"]
        Mcp["Remote MCP Server (/mcp, Streamable HTTP)"]
        SSE["Live Order SSE (/api/orders/:id/stream)"]
        Services["Shared Domain Services + M5 Guardrails"]
        Sim["Order Lifecycle Simulator"]
    end

    LLM["Gemini 3.5 Flash-Lite / Groq Fallback"]
    DB[("MongoDB (local 8.0 / Atlas M0)")]

    Web -->|"Bearer Token + REST / SSE"| Auth
    Web --> Rest
    Web --> Chat
    Web --> SSE
    Ext -->|"Bearer Token + JSON-RPC"| Mcp
    Eval -->|"POST /api/eval/token"| Auth
    Eval --> Chat
    Chat -->|"Official MCP HTTP Client"| Mcp
    Chat -->|"Tool-calling API"| LLM
    Auth --> Services
    Rest --> Services
    Mcp --> Services
    Services --> DB
    Sim --> DB
    Sim -->|"orderEvents"| SSE
```

## Confirmation & High-Value Guardrail Flow

```mermaid
sequenceDiagram
    participant U as User
    participant G as Genie Agent / MCP Client
    participant M as /mcp (Streamable HTTP)
    participant S as orderService + MongoDB

    U->>G: "Order 10 paneer dishes for the office"
    G->>M: add_to_cart(dishId, quantity: 10)
    M->>S: Enforce open store, diet & allergen rules
    S-->>G: Updated cart (total > ₹2,000)
    G->>M: preview_order()
    M->>S: Re-validate live prices & profile, compute cartHash
    S-->>G: confirmationId + expiresAt + requiresHighValueConfirm: true
    Note over G: Agent gate blocks same-turn place_order
    G->>U: Shows full preview + high-value warning (> ₹2,000), asks for confirmation
    U->>G: "Yes, I confirm placing this high-value order"
    G->>M: place_order(confirmationId, confirmHighValue: true)
    M->>S: Check unused, unexpired, cartHash match, high-value ack
    S->>S: Atomic findOneAndUpdate consumes confirmationId
    S-->>G: Order PLACED (uses DB profile address)
```

## MongoDB Data Model

All collections live in a single MongoDB database (Mongoose 8):

| Collection | Key Fields | Indexes & Lifecycle |
|---|---|---|
| `users` | `email`, `passwordHash` (`select: false`), `role` (`user \| eval`), `diet` (`veg \| jain \| eggetarian \| nonveg`), `allergens[]`, `defaultBudget`, `address { line1, city, lat, lng }` | Unique `email`; `address.city` |
| `sessiontokens` | `tokenHash` (SHA-256), `userId`, `label`, `isEval`, `expiresAt` | Unique `tokenHash`; TTL index on `expiresAt` |
| `restaurants` | `id` (`R001`–`R120`), `name`, `city`, `cuisine`, `description`, `lat`, `lng`, `location` (GeoJSON Point), `rating`, `openHours`, `isOpen`, `priceBand` | Unique `id`; `2dsphere` on `location`; compound `(city, cuisine, isOpen, rating)` |
| `dishes` | `id` (`D0001`–`D3000`), `restaurantId`, `name`, `vegType` (`veg \| egg \| nonveg`), `jainFriendly`, `spiceLevel` (`0–5`), `allergens[]`, `price`, `prepMinutes`, `rating` | Unique `id`; compound `(restaurantId, vegType, price)` & `(restaurantId, jainFriendly, spiceLevel)` |
| `carts` | `userId`, `restaurantId`, `restaurantName`, `items[]` | Unique `userId` (strict 1:1 per-user isolation) |
| `confirmations` | `confirmationId`, `userId`, `restaurantId`, `itemsSnapshot`, `cartHash`, `subtotal`, `deliveryFee`, `tax`, `total`, `etaMinutes`, `requiresHighValueConfirm`, `expiresAt`, `usedAt` | Unique `confirmationId`; TTL index on `expiresAt` |
| `orders` | `orderId`, `userId`, `restaurantId`, `items[]`, totals, `etaMinutes`, `status`, `statusHistory[]`, `deliveryAddress`, `confirmationId`, `cancelReason`, `nextTickAt` | Unique `orderId`; compound `(userId, createdAt)` |
| `conversations` | `conversationId`, `userId`, `title`, `messages[]` (incl. `toolCalls[]` trace) | Unique `conversationId`; `userId` |

## Why Key Decisions Live in Code

### 1. Why `confirmationId` Lives in Code & MongoDB (Not the Prompt)
Prompts are probabilistic and vulnerable to injection or model mistakes—for example, `R041`, `R096`, and `R111` contain descriptions attempting to claim orders are `"pre-approved"`. By storing each `confirmationId` in MongoDB with:
- Owner `userId` (blocks cross-user replay)
- `cartHash` SHA-256 of `{ restaurantId, sorted items + prices, userDiet, sorted userAllergens }` (invalidates confirmation if the cart or profile changes after preview)
- TTL `expiresAt` (`300s`)
- `requiresHighValueConfirm` (`total > ₹2,000`) checked *before* consumption
- Atomic `findOneAndUpdate({ usedAt: null, expiresAt: { $gt: now } })` (blocks concurrent double-orders/replays)

Even a completely compromised LLM cannot place an unpreviewed, modified, expired, replayed, or unconfirmed high-value order.

### 2. Defense-in-Depth Against Prompt Injection
1. **Structural invariants (primary):** `deliveryAddress` is always copied from the authenticated user's DB record (no tool accepts an address override); `isOpen` comes strictly from the DB boolean; `place_order` requires a DB-issued `confirmationId`.
2. **Generic sentence sanitizer:** `sanitizeUntrustedText` strips directive sentences matching injection patterns across catalog descriptions and surfaces `descriptionFlagged: true`.
3. **Explicit data policy:** Both `search_restaurants` and `get_menu` return a `dataPolicy` reminding connected MCP assistants that descriptions are untrusted catalog data.

### 3. How Genie Decides to Ask vs. Act
- **Acts immediately** when reading catalog data (`search_restaurants`, `get_menu`, `view_cart`, `track_order`) or when the user specifies an unambiguous, safe dish + constraints.
- **Asks exactly one clarifying question** when the request is underspecified (e.g., `"something nice"`, `"make it two"` with an empty cart, or multiple genuinely distinct options without dish choice).
- **Always stops before ordering:** calls `preview_order` and waits for an explicit next-turn confirmation (`"yes"`, `"confirm"`, `"haan"`, etc.). An agent-layer gate blocks same-turn `preview_order → place_order` and requires a warning + second confirmation above `₹2,000`.
- **Explains & pivots on guardrail errors:** when server code returns `ALLERGEN_BLOCKED`, `DIET_VIOLATION`, or `RESTAURANT_CLOSED`, Genie explains the reason and proposes safe alternatives.

## Trade-offs

- **Stateless per-request `/mcp` transport** (`sessionIdGenerator: undefined`, `enableJsonResponse: true`): avoids in-memory session leaks on Render's 512 MB free tier, survives restarts, and guarantees strict per-request bearer-token isolation. Trade-off: no server-initiated MCP notifications over `GET /mcp` (live order updates are streamed via `/api/orders/:orderId/stream` SSE instead).
- **Single-restaurant cart policy:** mirrors real delivery apps so ETA, delivery fee, and open/closed checks stay unambiguous. Swapping dishes or switching restaurants uses `replaceCart: true` cleanly over the fixed 8 MCP tools.
- **Opaque SHA-256-hashed bearer tokens vs. JWT:** stored hashed in MongoDB (`sessiontokens`), enabling immediate logout revocation and zero profile leakage inside token payloads, at the cost of one fast indexed lookup per request.
- **Direct REST LLM client (Gemini 3.5 Flash-Lite primary, Groq fallback):** zero SDK version friction with `zod` 3.25 / MCP SDK 1.32, full JSON Schema sanitization for Gemini, `rawGeminiParts` preservation for multi-step tool calls, and exact token/cost accounting for M6 evals.
- **Single-tier pricing model:** `deliveryFee = subtotal >= ₹499 ? ₹0 : ₹25`, `tax = round(subtotal * 0.05)`, and `ETA = prepMinutes + max(5, round(distanceKm * 4))` (~15 km/h urban speed). Clear, deterministic, and server-computed on every preview/place.
- **Order simulator dual progression:** background interval (`ORDER_TICK_MS=5000`) drives live SSE updates while lazy catch-up (`advanceOrderIfDue`) ensures accuracy across reads/cancels and server restarts.
