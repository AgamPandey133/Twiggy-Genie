import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getUserProfile, updateUserProfile } from '../services/authService.js';
import { DIETS } from '../utils/constants.js';

const updateProfileSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  diet: z.enum(DIETS).optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.coerce.number().min(0).max(100000).optional(),
  address: z
    .object({
      line1: z.string().min(1).max(200).optional(),
      city: z.string().min(1).max(80).optional(),
      lat: z.number().finite().min(-90).max(90).optional(),
      lng: z.number().finite().min(-180).max(180).optional(),
    })
    .optional(),
});

export const profileRouter = Router();

profileRouter.use(requireAuth);

profileRouter.get('/', async (req, res, next) => {
  try {
    const profile = await getUserProfile(req.user!.id);
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

profileRouter.patch('/', validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    const profile = await updateUserProfile(req.user!.id, req.body);
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});
