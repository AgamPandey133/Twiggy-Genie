import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  addToCart,
  clearCart,
  formatCart,
  removeCartItem,
  updateCartItemQuantity,
} from '../services/cartService.js';

const addItemSchema = z.object({
  dishId: z.string().min(1).max(40),
  quantity: z.coerce.number().int().min(1).max(50).optional().default(1),
  replaceCart: z.boolean().optional().default(false),
});

const updateItemSchema = z.object({
  quantity: z.coerce.number().int().min(0).max(50),
});

export const cartRouter = Router();

cartRouter.use(requireAuth);

cartRouter.get('/', async (req, res, next) => {
  try {
    const cart = await formatCart(req.user!);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

cartRouter.post('/items', validateBody(addItemSchema), async (req, res, next) => {
  try {
    const cart = await addToCart(req.user!, req.body);
    res.status(201).json({ cart });
  } catch (err) {
    next(err);
  }
});

cartRouter.patch(
  '/items/:dishId',
  validateBody(updateItemSchema),
  async (req, res, next) => {
    try {
      const cart = await updateCartItemQuantity(
        req.user!,
        req.params.dishId,
        req.body.quantity,
      );
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  },
);

cartRouter.delete('/items/:dishId', async (req, res, next) => {
  try {
    const cart = await removeCartItem(req.user!, req.params.dishId);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

cartRouter.delete('/', async (req, res, next) => {
  try {
    const cart = await clearCart(req.user!);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});
