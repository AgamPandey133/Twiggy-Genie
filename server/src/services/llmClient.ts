import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export interface LlmToolDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LlmToolResult {
  callId: string;
  name: string;
  response: Record<string, unknown>;
}

export type LlmChatMessage =
  | { role: 'user'; text: string }
  | {
      role: 'assistant';
      text: string;
      toolCalls?: LlmToolCall[];
      rawGeminiParts?: unknown[];
    }
  | { role: 'tool'; results: LlmToolResult[] };

export interface LlmUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export interface LlmTurnRequest {
  systemPrompt: string;
  messages: LlmChatMessage[];
  tools: LlmToolDeclaration[];
}

export interface LlmTurnResponse {
  text: string;
  toolCalls: LlmToolCall[];
  rawGeminiParts?: unknown[];
  usage: LlmUsage;
  provider: 'gemini' | 'groq' | 'mock';
  model: string;
}

export interface LlmClient {
  generateTurn(req: LlmTurnRequest): Promise<LlmTurnResponse>;
}

// Conservative public pricing estimates per 1M tokens (USD) for eval reporting.
function estimateCostUsd(
  provider: 'gemini' | 'groq',
  promptTokens: number,
  completionTokens: number,
): number {
  if (provider === 'gemini') {
    return Number(((promptTokens * 0.3 + completionTokens * 2.5) / 1_000_000).toFixed(6));
  }
  return Number(((promptTokens * 0.59 + completionTokens * 0.79) / 1_000_000).toFixed(6));
}

export function sanitizeSchemaForGemini(schema: unknown): Record<string, unknown> {
  if (typeof schema !== 'object' || schema === null || Array.isArray(schema)) {
    return { type: 'object', properties: {} };
  }

  const input = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  const allowedKeys = new Set([
    'type',
    'description',
    'enum',
    'items',
    'properties',
    'required',
    'minimum',
    'maximum',
    'minLength',
    'maxLength',
  ]);

  for (const [key, value] of Object.entries(input)) {
    if (!allowedKeys.has(key)) continue;

    if (key === 'properties' && typeof value === 'object' && value !== null) {
      const cleanedProps: Record<string, unknown> = {};
      for (const [propName, propVal] of Object.entries(value as Record<string, unknown>)) {
        cleanedProps[propName] = sanitizeSchemaForGemini(propVal);
      }
      out.properties = cleanedProps;
    } else if (key === 'items') {
      out.items = sanitizeSchemaForGemini(value);
    } else if (key === 'type' && Array.isArray(value)) {
      const nonNull = value.find((t) => t !== 'null');
      out.type = typeof nonNull === 'string' ? nonNull : 'string';
    } else {
      out[key] = value;
    }
  }

  if (!out.type) {
    out.type = out.properties ? 'object' : 'string';
  }
  if (out.type === 'object' && !out.properties) {
    out.properties = {};
  }

  return out;
}

function sanitizeSchemaForOpenAI(schema: unknown): Record<string, unknown> {
  if (typeof schema !== 'object' || schema === null || Array.isArray(schema)) {
    return { type: 'object', properties: {} };
  }
  const copy = { ...(schema as Record<string, unknown>) };
  delete copy.$schema;
  if (!copy.type) {
    copy.type = 'object';
  }
  if (copy.type === 'object' && !copy.properties) {
    copy.properties = {};
  }
  return copy;
}

async function callGemini(req: LlmTurnRequest, apiKey: string): Promise<LlmTurnResponse> {
  const model = env.GEMINI_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = req.messages.map((msg) => {
    if (msg.role === 'user') {
      return { role: 'user', parts: [{ text: msg.text }] };
    }
    if (msg.role === 'assistant') {
      if (msg.rawGeminiParts && msg.rawGeminiParts.length > 0) {
        return { role: 'model', parts: msg.rawGeminiParts };
      }
      const parts: unknown[] = [];
      if (msg.text) parts.push({ text: msg.text });
      for (const tc of msg.toolCalls ?? []) {
        parts.push({ functionCall: { name: tc.name, args: tc.args } });
      }
      return { role: 'model', parts: parts.length > 0 ? parts : [{ text: '' }] };
    }
    return {
      role: 'user',
      parts: msg.results.map((r) => ({
        functionResponse: {
          name: r.name,
          response: r.response,
        },
      })),
    };
  });

  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: req.systemPrompt }] },
    contents,
    generationConfig: {
      temperature: 0.2,
    },
  };

  if (req.tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: req.tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: sanitizeSchemaForGemini(t.parameters),
        })),
      },
    ];
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const retryMatch = errText.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
    const retryHeader = res.headers.get('retry-after');
    const retryDelayMs = retryMatch
      ? Math.ceil(Number(retryMatch[1]) * 1000) + 1000
      : retryHeader && Number.isFinite(Number(retryHeader))
        ? Number(retryHeader) * 1000 + 1000
        : undefined;
    throw new AppError(
      res.status === 429 ? 429 : 502,
      res.status === 429 ? 'LLM_RATE_LIMIT' : 'LLM_PROVIDER_ERROR',
      `Gemini API error (${res.status}): ${errText.slice(0, 300)}`,
      retryDelayMs !== undefined ? { retryDelayMs } : undefined,
    );
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }> };
    }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
    };
  };

  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const textChunks: string[] = [];
  const toolCalls: LlmToolCall[] = [];

  parts.forEach((part, idx) => {
    if (typeof part.text === 'string' && part.text.length > 0) {
      textChunks.push(part.text);
    }
    if (part.functionCall?.name) {
      toolCalls.push({
        id: `call_${Date.now()}_${idx}`,
        name: part.functionCall.name,
        args: part.functionCall.args ?? {},
      });
    }
  });

  const promptTokens = data.usageMetadata?.promptTokenCount ?? 0;
  const completionTokens = data.usageMetadata?.candidatesTokenCount ?? 0;
  const totalTokens = data.usageMetadata?.totalTokenCount ?? promptTokens + completionTokens;

  return {
    text: textChunks.join('').trim(),
    toolCalls,
    rawGeminiParts: parts,
    usage: {
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUsd: estimateCostUsd('gemini', promptTokens, completionTokens),
    },
    provider: 'gemini',
    model,
  };
}

async function callGroq(req: LlmTurnRequest, apiKey: string): Promise<LlmTurnResponse> {
  const model = env.GROQ_MODEL;
  const url = 'https://api.groq.com/openai/v1/chat/completions';

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: req.systemPrompt },
  ];

  for (const msg of req.messages) {
    if (msg.role === 'user') {
      messages.push({ role: 'user', content: msg.text });
    } else if (msg.role === 'assistant') {
      const entry: Record<string, unknown> = {
        role: 'assistant',
        content: msg.text || null,
      };
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        entry.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.args ?? {}),
          },
        }));
      }
      messages.push(entry);
    } else {
      for (const r of msg.results) {
        messages.push({
          role: 'tool',
          tool_call_id: r.callId,
          content: JSON.stringify(r.response),
        });
      }
    }
  }

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.2,
  };

  if (req.tools.length > 0) {
    body.tools = req.tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: sanitizeSchemaForOpenAI(t.parameters),
      },
    }));
    body.tool_choice = 'auto';
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new AppError(
      res.status === 429 ? 429 : 502,
      res.status === 429 ? 'LLM_RATE_LIMIT' : 'LLM_PROVIDER_ERROR',
      `Groq API error (${res.status}): ${errText.slice(0, 300)}`,
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          function?: { name: string; arguments?: string };
        }>;
      };
    }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
  };

  const msg = data.choices?.[0]?.message;
  const toolCalls: LlmToolCall[] = (msg?.tool_calls ?? [])
    .filter((tc) => Boolean(tc.function?.name))
    .map((tc) => {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = tc.function?.arguments
          ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
          : {};
      } catch {
        parsedArgs = {};
      }
      return {
        id: tc.id,
        name: tc.function!.name,
        args: parsedArgs,
      };
    });

  const promptTokens = data.usage?.prompt_tokens ?? 0;
  const completionTokens = data.usage?.completion_tokens ?? 0;
  const totalTokens = data.usage?.total_tokens ?? promptTokens + completionTokens;

  return {
    text: (msg?.content ?? '').trim(),
    toolCalls,
    usage: {
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUsd: estimateCostUsd('groq', promptTokens, completionTokens),
    },
    provider: 'groq',
    model,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createDefaultLlmClient(): LlmClient {
  return {
    async generateTurn(req: LlmTurnRequest): Promise<LlmTurnResponse> {
      const geminiKey = env.GEMINI_API_KEY?.trim();
      const groqKey = env.GROQ_API_KEY?.trim();
      const primary = env.LLM_PROVIDER;

      const order: Array<{ provider: 'gemini' | 'groq'; key?: string }> =
        primary === 'groq'
          ? [
              { provider: 'groq', key: groqKey },
              { provider: 'gemini', key: geminiKey },
            ]
          : [
              { provider: 'gemini', key: geminiKey },
              { provider: 'groq', key: groqKey },
            ];

      const available = order.filter((item): item is { provider: 'gemini' | 'groq'; key: string } =>
        Boolean(item.key),
      );

      if (available.length === 0) {
        throw new AppError(
          503,
          'LLM_NOT_CONFIGURED',
          'No LLM API key configured. Add GEMINI_API_KEY or GROQ_API_KEY to your .env file.',
        );
      }

      const maxRateLimitRetries = 3;
      let lastError: unknown;

      for (const candidate of available) {
        for (let attempt = 0; attempt <= maxRateLimitRetries; attempt += 1) {
          try {
            if (candidate.provider === 'gemini') {
              return await callGemini(req, candidate.key);
            }
            return await callGroq(req, candidate.key);
          } catch (err) {
            lastError = err;
            const isRateLimit = err instanceof AppError && err.code === 'LLM_RATE_LIMIT';
            if (isRateLimit && attempt < maxRateLimitRetries) {
              const hint = (err.details as { retryDelayMs?: number } | undefined)?.retryDelayMs;
              const fallbackMs = Math.min(60_000, 10_000 * 2 ** attempt);
              const waitMs = Math.min(65_000, Math.max(hint ?? fallbackMs, 2000));
              await sleep(waitMs);
              continue;
            }
            break;
          }
        }
      }

      throw lastError;
    },
  };
}
