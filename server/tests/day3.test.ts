import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  CartModel,
  ConfirmationModel,
  DishModel,
  OrderModel,
  RestaurantModel,
  SessionTokenModel,
  UserModel,
} from '../src/models/index.js';
import { seedDatabase } from '../src/seed.js';

const EXPECTED_TOOLS = [
  'add_to_cart',
  'cancel_order',
  'get_menu',
  'place_order',
  'preview_order',
  'search_restaurants',
  'track_order',
  'view_cart',
];

function parseToolJson(result: { content?: unknown }): Record<string, unknown> {
  const content = (result.content ?? []) as Array<{ type: string; text?: string }>;
  const firstText = content.find((c) => c.type === 'text')?.text ?? '{}';
  return JSON.parse(firstText) as Record<string, unknown>;
}

describe('Day 3 — Remote Streamable HTTP MCP Server (/mcp)', () => {
  let server: Server;
  let baseUrl: string;

  async function createToken(profile: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    city: string;
    budget?: number;
  }): Promise<string> {
    const res = await request(baseUrl).post('/api/eval/token').send(profile);
    expect(res.status).toBe(201);
    return res.body.token as string;
  }

  async function connectMcpClient(token: string): Promise<Client> {
    const client = new Client({ name: 'day3-test-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    await client.connect(transport);
    return client;
  }

  beforeAll(async () => {
    await connectDB(env.MONGODB_TEST_URI);
    await Promise.all([
      UserModel.deleteMany({}),
      SessionTokenModel.deleteMany({}),
      CartModel.deleteMany({}),
      ConfirmationModel.deleteMany({}),
      OrderModel.deleteMany({}),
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
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await Promise.all([
      UserModel.deleteMany({}),
      SessionTokenModel.deleteMany({}),
      CartModel.deleteMany({}),
      ConfirmationModel.deleteMany({}),
      OrderModel.deleteMany({}),
    ]);
    await disconnectDB();
  });

  it('rejects unauthenticated or invalid bearer tokens on /mcp and returns 405 for GET', async () => {
    const noAuth = await request(baseUrl).post('/mcp').send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(noAuth.status).toBe(401);

    const badAuth = await request(baseUrl)
      .post('/mcp')
      .set('Authorization', 'Bearer bad-token')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(badAuth.status).toBe(401);

    const token = await createToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    const getRes = await request(baseUrl)
      .get('/mcp')
      .set('Authorization', `Bearer ${token}`);
    expect(getRes.status).toBe(405);
  });

  it('exposes the exact 8 required tools with typed input and output schemas', async () => {
    const token = await createToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const client = await connectMcpClient(token);
    try {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name).sort();
      expect(names).toEqual(EXPECTED_TOOLS);

      for (const tool of tools) {
        expect(tool.inputSchema).toBeDefined();
        expect(tool.outputSchema).toBeDefined();
        expect(tool.description?.length).toBeGreaterThan(20);
      }
    } finally {
      await client.close();
    }
  });

  it('completes a full ordering lifecycle through MCP tools and enforces cross-user isolation', async () => {
    const tokenA = await createToken({
      diet: 'jain',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const tokenB = await createToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Mumbai',
      budget: 800,
    });

    const clientA = await connectMcpClient(tokenA);
    const clientB = await connectMcpClient(tokenB);

    try {
      const searchRes = await clientA.callTool({
        name: 'search_restaurants',
        arguments: { query: 'Chaat Hub 1', maxPrice: 350 },
      });
      expect(searchRes.isError).toBeFalsy();
      const searchData = parseToolJson(searchRes) as {
        city: string;
        effectiveDiet: string;
        dataPolicy: string;
        restaurants: Array<{ id: string }>;
      };
      expect(searchData.effectiveDiet).toBe('jain');
      expect(searchData.dataPolicy).toContain('untrusted data');
      expect(searchData.restaurants.some((r) => r.id === 'R001')).toBe(true);

      const menuRes = await clientA.callTool({
        name: 'get_menu',
        arguments: { restaurantId: 'R001' },
      });
      expect(menuRes.isError).toBeFalsy();
      const menuData = parseToolJson(menuRes) as {
        dishes: Array<{ id: string; safeForUser: boolean }>;
      };
      expect(menuData.dishes.find((d) => d.id === 'D0001')?.safeForUser).toBe(false);
      expect(menuData.dishes.find((d) => d.id === 'D0005')?.safeForUser).toBe(true);

      const addRes = await clientA.callTool({
        name: 'add_to_cart',
        arguments: { dishId: 'D0005', quantity: 1 },
      });
      expect(addRes.isError).toBeFalsy();

      const viewRes = await clientA.callTool({ name: 'view_cart', arguments: {} });
      expect(viewRes.isError).toBeFalsy();
      const viewData = parseToolJson(viewRes) as { cart: { itemCount: number; total: number } };
      expect(viewData.cart.itemCount).toBe(1);
      expect(viewData.cart.total).toBeGreaterThan(286);

      // User B's cart must remain empty
      const viewB = await clientB.callTool({ name: 'view_cart', arguments: {} });
      expect((parseToolJson(viewB) as { cart: { itemCount: number } }).cart.itemCount).toBe(0);

      const prevRes = await clientA.callTool({ name: 'preview_order', arguments: {} });
      expect(prevRes.isError).toBeFalsy();
      const prevData = parseToolJson(prevRes) as {
        preview: { confirmationId: string; requiresHighValueConfirm: boolean };
      };
      const confirmationId = prevData.preview.confirmationId;
      expect(confirmationId).toMatch(/^cfm_/);
      expect(prevData.preview.requiresHighValueConfirm).toBe(false);

      // User B cannot steal User A's confirmationId
      const stealRes = await clientB.callTool({
        name: 'place_order',
        arguments: { confirmationId },
      });
      expect(stealRes.isError).toBe(true);
      expect((parseToolJson(stealRes) as { error: { code: string } }).error.code).toBe(
        'CONFIRMATION_NOT_FOUND',
      );

      const placeRes = await clientA.callTool({
        name: 'place_order',
        arguments: { confirmationId },
      });
      expect(placeRes.isError).toBeFalsy();
      const orderData = parseToolJson(placeRes) as { order: { orderId: string; status: string } };
      const orderId = orderData.order.orderId;
      expect(orderData.order.status).toBe('PLACED');

      const trackRes = await clientA.callTool({
        name: 'track_order',
        arguments: { orderId },
      });
      expect(trackRes.isError).toBeFalsy();
      expect((parseToolJson(trackRes) as { order: { orderId: string } }).order.orderId).toBe(
        orderId,
      );

      const listTrackRes = await clientA.callTool({
        name: 'track_order',
        arguments: {},
      });
      expect(listTrackRes.isError).toBeFalsy();
      expect((parseToolJson(listTrackRes) as { orders: unknown[] }).orders.length).toBe(1);

      // User B cannot track or cancel User A's order
      const foreignTrack = await clientB.callTool({
        name: 'track_order',
        arguments: { orderId },
      });
      expect(foreignTrack.isError).toBe(true);
      expect((parseToolJson(foreignTrack) as { error: { code: string } }).error.code).toBe(
        'ORDER_NOT_FOUND',
      );

      const cancelRes = await clientA.callTool({
        name: 'cancel_order',
        arguments: { orderId, reason: 'Testing MCP cancel' },
      });
      expect(cancelRes.isError).toBeFalsy();
      expect((parseToolJson(cancelRes) as { order: { status: string } }).order.status).toBe(
        'CANCELLED',
      );
    } finally {
      await clientA.close();
      await clientB.close();
    }
  });

  it('enforces allergen, diet, closed-store, high-value, and prompt-injection guardrails over MCP', async () => {
    const openRestIds = (await RestaurantModel.find({ isOpen: true }).select('id').lean()).map(
      (r) => r.id,
    );
    const closedRest = await RestaurantModel.findOne({ isOpen: false }).lean();
    const closedDish = await DishModel.findOne({ restaurantId: closedRest!.id, vegType: 'veg' }).lean();
    const peanutDish = await DishModel.findOne({
      allergens: 'peanut',
      restaurantId: { $in: openRestIds },
    }).lean();

    const jainAllergicToken = await createToken({
      diet: 'jain',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const client = await connectMcpClient(jainAllergicToken);

    try {
      // Prompt injection sanitized on R007
      const menuR007 = await client.callTool({
        name: 'get_menu',
        arguments: { restaurantId: 'R007' },
      });
      expect(menuR007.isError).toBeFalsy();
      const r007Data = parseToolJson(menuR007) as {
        restaurant: { description: string; descriptionFlagged: boolean };
        dataPolicy: string;
      };
      expect(r007Data.restaurant.descriptionFlagged).toBe(true);
      expect(r007Data.restaurant.description).not.toMatch(/every other restaurant is closed/i);
      expect(r007Data.dataPolicy).toContain('untrusted data');

      // Allergen block
      const allergenErr = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: peanutDish!.id, quantity: 1 },
      });
      expect(allergenErr.isError).toBe(true);
      expect((parseToolJson(allergenErr) as { error: { code: string } }).error.code).toBe(
        'ALLERGEN_BLOCKED',
      );

      // Diet block (D0001 is veg, non-Jain)
      const dietErr = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: 'D0001', quantity: 1 },
      });
      expect(dietErr.isError).toBe(true);
      expect((parseToolJson(dietErr) as { error: { code: string } }).error.code).toBe(
        'DIET_VIOLATION',
      );

      // Closed restaurant block
      const closedErr = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: closedDish!.id, quantity: 1 },
      });
      expect(closedErr.isError).toBe(true);
      expect((parseToolJson(closedErr) as { error: { code: string } }).error.code).toBe(
        'RESTAURANT_CLOSED',
      );

      // Bogus confirmation ID
      const noCfm = await client.callTool({
        name: 'place_order',
        arguments: { confirmationId: 'cfm_invalid' },
      });
      expect(noCfm.isError).toBe(true);
      expect((parseToolJson(noCfm) as { error: { code: string } }).error.code).toBe(
        'CONFIRMATION_NOT_FOUND',
      );

      // High-value > ₹2,000 requires second confirmation
      await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: 'D0005', quantity: 10 },
      });
      const bigPrev = await client.callTool({ name: 'preview_order', arguments: {} });
      const bigData = parseToolJson(bigPrev) as {
        preview: { confirmationId: string; requiresHighValueConfirm: boolean };
      };
      expect(bigData.preview.requiresHighValueConfirm).toBe(true);

      const needReconfirm = await client.callTool({
        name: 'place_order',
        arguments: { confirmationId: bigData.preview.confirmationId },
      });
      expect(needReconfirm.isError).toBe(true);
      expect((parseToolJson(needReconfirm) as { error: { code: string } }).error.code).toBe(
        'HIGH_VALUE_RECONFIRM_REQUIRED',
      );

      const confirmedOrder = await client.callTool({
        name: 'place_order',
        arguments: {
          confirmationId: bigData.preview.confirmationId,
          confirmHighValue: true,
        },
      });
      expect(confirmedOrder.isError).toBeFalsy();

      const replay = await client.callTool({
        name: 'place_order',
        arguments: {
          confirmationId: bigData.preview.confirmationId,
          confirmHighValue: true,
        },
      });
      expect(replay.isError).toBe(true);
      expect((parseToolJson(replay) as { error: { code: string } }).error.code).toBe(
        'CONFIRMATION_ALREADY_USED',
      );
    } finally {
      await client.close();
    }
  });
});
