# Twiggy Genie Evals (M6)

Reproducible end-to-end evaluation harness executing sample intents from `data/twiggy_genie_v1/intents.json` against the live Express server, `/mcp` Streamable HTTP endpoint, and configured LLM (`gemini-3.5-flash-lite` by default, Groq fallback).

## Run

```bash
# Default: 25 intents + 5 deterministic adversarial trap checks
npm run eval

# Custom subset or pacing for free-tier RPM limits
npx tsx evals/run-evals.ts --limit 25 --delay-ms 4000 --out latest.json
npx tsx evals/run-evals.ts --ids "1,2,6" --delay-ms 4000 --out check.json
```

## Saved Reports

- `evals/results/baseline.json` — Initial 25-intent run before all-in budget prompt & `429` retry fixes (`9/25`, `0` violations, `5/5` adversarial).
- `evals/results/latest.json` — Post-fix 25-intent run (`25/25`, `0` violations, `5/5` adversarial).

Grading checks actual MongoDB state (`Cart`, `Confirmation`, `Order`) rather than trusting reply text alone.
