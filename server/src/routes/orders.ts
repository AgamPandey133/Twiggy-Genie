import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  cancelOrderForUser,
  getOrderForUser,
  listOrdersForUser,
  placeOrder,
  previewOrder,
} from '../services/orderService.js';
import { orderEvents } from '../services/orderSimulator.js';

const placeOrderSchema = z.object({
  confirmationId: z.string().optional(),
  confirmHighValue: z.boolean().optional(),
});

const cancelOrderSchema = z.object({
  reason: z.string().max(240).optional(),
});

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

ordersRouter.get('/', async (req, res, next) => {
  try {
    const rawLimit = Number(req.query.limit ?? 20);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 20;
    const orders = await listOrdersForUser(req.user!, limit);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

ordersRouter.post('/preview', async (req, res, next) => {
  try {
    const preview = await previewOrder(req.user!);
    res.json({ preview });
  } catch (err) {
    next(err);
  }
});

ordersRouter.post('/', validateBody(placeOrderSchema), async (req, res, next) => {
  try {
    const order = await placeOrder(req.user!, req.body);
    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
});

ordersRouter.get('/:orderId', async (req, res, next) => {
  try {
    const order = await getOrderForUser(req.user!, req.params.orderId);
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

// G3: Live order tracking pushed over SSE.
ordersRouter.get('/:orderId/stream', async (req, res, next) => {
  try {
    const initialOrder = await getOrderForUser(req.user!, req.params.orderId);
    const targetOrderId = initialOrder.orderId;
    const ownerId = req.user!.id;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeStatus = (payload: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: status\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    writeStatus({
      orderId: initialOrder.orderId,
      status: initialOrder.status,
      statusHistory: initialOrder.statusHistory,
      etaMinutes: initialOrder.etaMinutes,
      updatedAt: initialOrder.updatedAt,
    });

    if (initialOrder.status === 'DELIVERED' || initialOrder.status === 'CANCELLED') {
      res.end();
      return;
    }

    const onStatus = (event: {
      orderId: string;
      userId: string;
      status: string;
      statusHistory: unknown[];
      etaMinutes: number;
      updatedAt: string;
    }) => {
      if (event.orderId !== targetOrderId || event.userId !== ownerId) return;
      writeStatus({
        orderId: event.orderId,
        status: event.status,
        statusHistory: event.statusHistory,
        etaMinutes: event.etaMinutes,
        updatedAt: event.updatedAt,
      });
      if (event.status === 'DELIVERED' || event.status === 'CANCELLED') {
        cleanup();
        if (!res.writableEnded) res.end();
      }
    };

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) res.write(': keepalive\n\n');
    }, 15000);

    const cleanup = () => {
      clearInterval(heartbeat);
      orderEvents.off('status', onStatus);
    };

    orderEvents.on('status', onStatus);
    req.on('close', cleanup);
  } catch (err) {
    next(err);
  }
});

ordersRouter.post(
  '/:orderId/cancel',
  validateBody(cancelOrderSchema),
  async (req, res, next) => {
    try {
      const order = await cancelOrderForUser(
        req.user!,
        req.params.orderId,
        req.body.reason,
      );
      res.json({ order });
    } catch (err) {
      next(err);
    }
  },
);
