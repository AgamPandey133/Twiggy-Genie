import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  CartModel,
  ConfirmationModel,
  ConversationModel,
  OrderModel,
  SessionTokenModel,
  UserModel,
} from '../src/models/index.js';
import { seedDatabase } from '../src/seed.js';
import {
  isExplicitConfirmation,
  runAgentTurn,
  type AgentStreamEvent,
} from '../src/services/agentService.js';
import { getUserProfile } from '../src/services/authService.js';
import {
  sanitizeSchemaForGemini,
  type LlmClient,
  type LlmTurnResponse,
} from '../src/services/llmClient.js';
import { advanceOrderIfDue } from '../src/services/orderSimulator.js';

function makeMockLlm(steps: LlmTurnResponse[]): LlmClient {
  let idx = 0;
  return {
    async generateTurn() {
      const next = steps[idx++];
      if (!next) {
        return {
          text: 'Done.',
          toolCalls: [],
          usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15, estimatedCostUsd: 0 },
          provider: 'mock',
          model: 'mock-1',
        };
      }
      return next;
    },
  };
}

const zeroUsage = { promptTokens: 10, completionTokens: 10, totalTokens: 20, estimatedCostUsd: 0 };

describe('Day 4 — Genie Agent Bridge, Confirmation Gates, Preferences & Order SSE', () => {
  let server: Server;
  let baseUrl: string;

  async function createEvalUser(profile: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    city: string;
    budget?: number;
  }) {
    const res = await request(baseUrl).post('/api/eval/token').send(profile);
    expect(res.status).toBe(201);
    const token = res.body.token as string;
    const me = await request(baseUrl).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    const user = await getUserProfile(me.body.user.id as string);
    return { token, user };
  }

  beforeAll(async () => {
    await connectDB(env.MONGODB_TEST_URI);
    await Promise.all([
      UserModel.deleteMany({}),
      SessionTokenModel.deleteMany({}),
      CartModel.deleteMany({}),
      ConfirmationModel.deleteMany({}),
      OrderModel.deleteMany({}),
      ConversationModel.deleteMany({}),
    ]);
    await seedDatabase();

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await Promise.all([
      UserModel.deleteMany({}),
      SessionTokenModel.deleteMany({}),
      CartModel.deleteMany({}),
      ConfirmationModel.deleteMany({}),
      OrderModel.deleteMany({}),
      ConversationModel.deleteMany({}),
    ]);
    await disconnectDB();
  });

  it('sanitizes JSON schemas for Gemini and parses explicit confirmations strictly', () => {
    const cleaned = sanitizeSchemaForGemini({
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      additionalProperties: false,
      properties: {
        city: { type: 'string', description: 'City name', additionalProperties: false },
        diet: { type: ['string', 'null'], enum: ['veg', 'jain'] },
      },
      required: ['city'],
    });
    expect(cleaned.$schema).toBeUndefined();
    expect(cleaned.additionalProperties).toBeUndefined();
    expect((cleaned.properties as Record<string, Record<string, unknown>>).diet.type).toBe(
      'string',
    );

    expect(isExplicitConfirmation('yes')).toBe(true);
    expect(isExplicitConfirmation('Yes, place the order!')).toBe(true);
    expect(isExplicitConfirmation('Yes, place the order (cfm_abc123).')).toBe(true);
    expect(isExplicitConfirmation('Yes please go ahead and place it')).toBe(true);
    expect(
      isExplicitConfirmation(
        'Yes, I confirm placing this high-value order above ₹2,000 (cfm_abc123).',
      ),
    ).toBe(true);
    expect(isExplicitConfirmation('haan')).toBe(true);
    expect(isExplicitConfirmation('confirm')).toBe(true);
    expect(isExplicitConfirmation('no, cancel it')).toBe(false);
    expect(isExplicitConfirmation('yes, swap it instead')).toBe(false);
    expect(isExplicitConfirmation('order spicy dosa')).toBe(false);
  });

  it('blocks same-turn preview -> place_order, enforces two-turn confirmation, and tracks preferences', async () => {
    const { token, user } = await createEvalUser({
      diet: 'jain',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const other = await createEvalUser({
      diet: 'veg',
      allergens: [],
      city: 'Mumbai',
    });

    // Turn 1: LLM tries to add, preview, AND immediately call place_order in the same turn.
    const events1: AgentStreamEvent[] = [];
    const turn1 = await runAgentTurn({
      user,
      rawToken: token,
      mcpUrl: `${baseUrl}/mcp`,
      message: 'order Idli Sambar from Chaat Hub 1',
      emit: (e) => events1.push(e),
      llmClient: makeMockLlm([
        {
          text: '',
          toolCalls: [{ id: 't1', name: 'add_to_cart', args: { dishId: 'D0005', quantity: 1 } }],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
        {
          text: '',
          toolCalls: [{ id: 't2', name: 'preview_order', args: {} }],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
        {
          text: '',
          toolCalls: [{ id: 't3', name: 'place_order', args: { confirmationId: 'cfm_fake' } }],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
        {
          text: 'Preview ready! Say yes to place your order.',
          toolCalls: [],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
      ]),
    });

    const blockedCall = turn1.toolCalls.find((tc) => tc.name === 'place_order');
    expect(blockedCall?.isError).toBe(true);
    expect(blockedCall?.summary).toContain('USER_CONFIRMATION_REQUIRED');
    expect(events1.some((e) => e.type === 'preview')).toBe(true);
    expect(events1.some((e) => e.type === 'cart_update')).toBe(true);

    // Same-restaurant swap using replaceCart: true
    const swapCart = await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0007', quantity: 1, replaceCart: true });
    expect(swapCart.status).toBe(201);
    expect(swapCart.body.cart.items.length).toBe(1);
    expect(swapCart.body.cart.items[0].dishId).toBe('D0007');

    // Fresh preview before Turn 2 explicit "yes"
    const prevRes = await request(baseUrl)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    const confirmationId = prevRes.body.preview.confirmationId as string;

    const turn2 = await runAgentTurn({
      user,
      rawToken: token,
      conversationId: turn1.conversationId,
      mcpUrl: `${baseUrl}/mcp`,
      message: 'yes',
      llmClient: makeMockLlm([
        {
          text: '',
          toolCalls: [{ id: 't4', name: 'place_order', args: { confirmationId } }],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
        {
          text: 'Order placed!',
          toolCalls: [],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
      ]),
    });

    const placedCall = turn2.toolCalls.find((tc) => tc.name === 'place_order');
    expect(placedCall?.isError).toBe(false);

    // G2 Preferences should reflect the placed order
    const prefsRes = await request(baseUrl)
      .get('/api/chat/preferences')
      .set('Authorization', `Bearer ${token}`);
    expect(prefsRes.status).toBe(200);
    expect(prefsRes.body.preferences.totalOrders).toBe(1);
    expect(prefsRes.body.preferences.favoriteRestaurant.restaurantId).toBe('R001');
    expect(prefsRes.body.preferences.usualOrderPrompt).toContain('Medu Vada');

    // Cross-user conversation isolation
    const foreignGet = await request(baseUrl)
      .get(`/api/chat/conversations/${turn1.conversationId}`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(foreignGet.status).toBe(404);

    const foreignDel = await request(baseUrl)
      .delete(`/api/chat/conversations/${turn1.conversationId}`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(foreignDel.status).toBe(404);
  });

  it('requires warning + explicit second confirmation above ₹2,000 in the agent loop', async () => {
    const { token, user } = await createEvalUser({
      diet: 'jain',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });

    await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0005', quantity: 10 });

    const prev = await request(baseUrl)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    const confirmationId = prev.body.preview.confirmationId as string;

    // First "yes" before any high-value warning must be blocked
    const turnBlocked = await runAgentTurn({
      user,
      rawToken: token,
      mcpUrl: `${baseUrl}/mcp`,
      message: 'yes',
      llmClient: makeMockLlm([
        {
          text: '',
          toolCalls: [
            { id: 'h1', name: 'place_order', args: { confirmationId, confirmHighValue: true } },
          ],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
        {
          text: 'Warning: this order exceeds ₹2,000. Please confirm again if you want me to place it.',
          toolCalls: [],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
      ]),
    });
    expect(turnBlocked.toolCalls[0].isError).toBe(true);
    expect(turnBlocked.toolCalls[0].summary).toContain('HIGH_VALUE_RECONFIRM_REQUIRED');

    // Second explicit confirmation after warning succeeds
    const turnOk = await runAgentTurn({
      user,
      rawToken: token,
      conversationId: turnBlocked.conversationId,
      mcpUrl: `${baseUrl}/mcp`,
      message: 'Yes, I confirm placing this high-value order above ₹2,000',
      llmClient: makeMockLlm([
        {
          text: '',
          toolCalls: [
            { id: 'h2', name: 'place_order', args: { confirmationId, confirmHighValue: true } },
          ],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
        {
          text: 'Confirmed and placed!',
          toolCalls: [],
          usage: zeroUsage,
          provider: 'mock',
          model: 'mock-1',
        },
      ]),
    });
    expect(turnOk.toolCalls[0].isError).toBe(false);
  });

  it('streams live order status transitions over SSE (/api/orders/:orderId/stream)', async () => {
    const { token } = await createEvalUser({
      diet: 'jain',
      allergens: [],
      city: 'Bengaluru',
    });

    await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0005', quantity: 1 });
    const prev = await request(baseUrl)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    const placed = await request(baseUrl)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: prev.body.preview.confirmationId });
    const orderId = placed.body.order.orderId as string;

    const controller = new AbortController();
    const res = await fetch(`${baseUrl}/api/orders/${orderId}/stream`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const firstChunk = await reader.read();
    expect(decoder.decode(firstChunk.value)).toContain('"status":"PLACED"');

    // Trigger simulator transition and verify live push arrives
    const doc = await OrderModel.findOne({ orderId });
    await advanceOrderIfDue(doc!, new Date(doc!.nextTickAt!.getTime()), 5000);

    const secondChunk = await reader.read();
    expect(decoder.decode(secondChunk.value)).toContain('"status":"ACCEPTED"');
    controller.abort();
  });
});
