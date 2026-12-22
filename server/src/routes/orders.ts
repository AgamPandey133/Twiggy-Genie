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
