import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { loginUser, revokeTokenByHash, signupUser } from '../services/authService.js';
import { DIETS } from '../utils/constants.js';

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  name: z.string().min(1).max(100),
  diet: z.enum(DIETS).optional().default('veg'),
  allergens: z.array(z.string()).optional().default([]),
  defaultBudget: z.coerce.number().min(0).max(100000).optional().default(500),
  address: z.object({
    line1: z.string().min(1).max(200),
    city: z.string().min(1).max(80),
    lat: z.number().finite().min(-90).max(90).optional(),
    lng: z.number().finite().min(-180).max(180).optional(),
  }),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const authRouter = Router();

authRouter.post('/signup', validateBody(signupSchema), async (req, res, next) => {
  try {
    const result = await signupUser(req.body);
    res.status(201).json({
      token: result.token,
      expiresAt: result.expiresAt.toISOString(),
      user: result.user,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const result = await loginUser(req.body);
    res.json({
      token: result.token,
      expiresAt: result.expiresAt.toISOString(),
      user: result.user,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    if (req.tokenHash) {
      await revokeTokenByHash(req.tokenHash);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user, isEval: req.isEvalToken ?? false });
});
