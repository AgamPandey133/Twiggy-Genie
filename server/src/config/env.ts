import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRootEnv = path.resolve(__dirname, '../../../.env');

dotenv.config({ path: repoRootEnv });
dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/twiggy_genie'),
  MONGODB_TEST_URI: z
    .string()
    .min(1)
    .default('mongodb://127.0.0.1:27017/twiggy_genie_test'),
  AUTH_TOKEN_TTL_HOURS: z.coerce.number().positive().default(168),
  EVAL_TOKEN_TTL_HOURS: z.coerce.number().positive().default(24),
  CONFIRMATION_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  HIGH_VALUE_THRESHOLD_INR: z.coerce.number().positive().default(2000),
  ORDER_TICK_MS: z.coerce.number().int().positive().default(5000),
  SEED_DEMO_USERS: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  DEMO_USER_PASSWORD: z.string().min(8).default('TwiggyDemo123!'),
  LLM_PROVIDER: z.enum(['gemini', 'groq']).default('gemini'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default('llama-3.3-70b-versatile'),
  SELF_MCP_URL: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = envSchema.parse(process.env);
  }
  return cachedEnv;
}

export const env = getEnv();
