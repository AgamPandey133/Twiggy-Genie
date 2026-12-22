import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import {
  getRestaurantById,
  getRestaurantMenu,
  searchRestaurants,
} from '../services/catalogService.js';
import { DIETS } from '../utils/constants.js';

const booleanParam = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

const searchQuerySchema = z.object({
  city: z.string().max(80).optional(),
  cuisine: z.string().max(80).optional(),
  query: z.string().max(120).optional(),
  diet: z.enum(DIETS).optional(),
  excludeAllergens: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
    ),
  maxPrice: z.coerce.number().min(0).max(100000).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  minSpice: z.coerce.number().int().min(0).max(5).optional(),
  maxSpice: z.coerce.number().int().min(0).max(5).optional(),
  maxEta: z.coerce.number().min(1).max(240).optional(),
  openOnly: booleanParam.optional(),
  sortBy: z.enum(['rating', 'eta', 'price']).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

const menuQuerySchema = z.object({
  query: z.string().max(120).optional(),
  maxPrice: z.coerce.number().min(0).max(100000).optional(),
  minSpice: z.coerce.number().int().min(0).max(5).optional(),
  maxSpice: z.coerce.number().int().min(0).max(5).optional(),
  diet: z.enum(DIETS).optional(),
  safeOnly: booleanParam.optional(),
});

export const restaurantsRouter = Router();

restaurantsRouter.use(requireAuth);

restaurantsRouter.get('/', validateQuery(searchQuerySchema), async (req, res, next) => {
  try {
    const q = res.locals.validatedQuery as z.infer<typeof searchQuerySchema>;
    const result = await searchRestaurants(req.user!, q);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

restaurantsRouter.get('/:id', async (req, res, next) => {
  try {
    const restaurant = await getRestaurantById(req.user!, req.params.id);
    res.json({ restaurant });
  } catch (err) {
    next(err);
  }
});

restaurantsRouter.get('/:id/menu', validateQuery(menuQuerySchema), async (req, res, next) => {
  try {
    const q = res.locals.validatedQuery as z.infer<typeof menuQuerySchema>;
    const menu = await getRestaurantMenu(req.user!, req.params.id, q);
    res.json(menu);
  } catch (err) {
    next(err);
  }
});
