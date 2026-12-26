import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middleware/validate.js';
import { createEvalUserAndToken } from '../services/authService.js';
import { DIETS } from '../utils/constants.js';
import { normalizeDiet } from '../utils/normalize.js';

const dietField = z.preprocess(
  (val) => (typeof val === 'string' ? (normalizeDiet(val) ?? val) : val),
  z.enum(DIETS),
);

const evalTokenSchema = z.object({
  diet: dietField,
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().min(1).max(80),
  budget: z.coerce.number().min(0).max(100000).optional().default(500),
  address: z.string().max(200).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
});

export const evalRouter = Router();

// Required automated test contract:
// POST /api/eval/token -> {"token": "..."}
evalRouter.post('/token', validateBody(evalTokenSchema), async (req, res, next) => {
  try {
    const result = await createEvalUserAndToken(req.body);
    res.status(201).json({
      token: result.token,
    });
  } catch (err) {
    next(err);
  }
});
