import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { SessionTokenModel, UserModel } from '../models/index.js';
import type { PublicUser } from '../types/express.js';
import type { Diet } from '../utils/constants.js';
import { AppError } from '../utils/errors.js';
import { getCityDefaultCoords, normalizeAllergens, normalizeCity } from '../utils/normalize.js';

const BCRYPT_ROUNDS = 10;

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateOpaqueToken(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(24).toString('base64url')}`;
}

export function toPublicUser(user: {
  _id: { toString(): string };
  email: string;
  name: string;
  role: 'user' | 'eval';
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
  address: { line1: string; city: string; lat: number; lng: number };
  createdAt?: Date;
  updatedAt?: Date;
}): PublicUser {
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
    diet: user.diet,
    allergens: [...user.allergens],
    defaultBudget: user.defaultBudget,
    address: {
      line1: user.address.line1,
      city: user.address.city,
      lat: user.address.lat,
      lng: user.address.lng,
    },
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function issueToken(
  userId: string,
  options: { isEval?: boolean; label?: string; ttlHours?: number } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const isEval = options.isEval ?? false;
  const ttlHours =
    options.ttlHours ?? (isEval ? env.EVAL_TOKEN_TTL_HOURS : env.AUTH_TOKEN_TTL_HOURS);
  const rawToken = generateOpaqueToken(isEval ? 'tge' : 'tgu');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  await SessionTokenModel.create({
    tokenHash,
    userId,
    label: options.label ?? (isEval ? 'eval' : 'session'),
    isEval,
    expiresAt,
  });

  return { token: rawToken, expiresAt };
}

export interface SignupInput {
  email: string;
  password: string;
  name: string;
  diet?: Diet;
  allergens?: string[];
  defaultBudget?: number;
  address: {
    line1: string;
    city: string;
    lat?: number;
    lng?: number;
  };
}

export async function signupUser(
  input: SignupInput,
): Promise<{ token: string; expiresAt: Date; user: PublicUser }> {
  const email = input.email.trim().toLowerCase();
  const existing = await UserModel.findOne({ email }).lean();
  if (existing) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
  }

  const city = normalizeCity(input.address.city);
  const fallbackCoords = getCityDefaultCoords(city);
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  const created = await UserModel.create({
    email,
    passwordHash,
    name: input.name.trim(),
    role: 'user',
    diet: input.diet ?? 'veg',
    allergens: normalizeAllergens(input.allergens ?? []),
    defaultBudget: input.defaultBudget ?? 500,
    address: {
      line1: input.address.line1.trim(),
      city,
      lat: input.address.lat ?? fallbackCoords.lat,
      lng: input.address.lng ?? fallbackCoords.lng,
    },
  });

  const { token, expiresAt } = await issueToken(created._id.toString(), {
    isEval: false,
    label: 'signup',
  });

  return {
    token,
    expiresAt,
    user: toPublicUser(created),
  };
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<{ token: string; expiresAt: Date; user: PublicUser }> {
  const email = input.email.trim().toLowerCase();
  const user = await UserModel.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const ok = await bcrypt.compare(input.password, user.passwordHash);
  if (!ok) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const { token, expiresAt } = await issueToken(user._id.toString(), {
    isEval: false,
    label: 'login',
  });

  return {
    token,
    expiresAt,
    user: toPublicUser(user),
  };
}

export interface EvalProfileInput {
  diet: Diet;
  allergens?: string[];
  city: string;
  budget?: number;
  address?: string;
  lat?: number;
  lng?: number;
}

export async function createEvalUserAndToken(
  input: EvalProfileInput,
): Promise<{ token: string; expiresAt: Date; user: PublicUser }> {
  const city = normalizeCity(input.city);
  const fallbackCoords = getCityDefaultCoords(city);
  const suffix = crypto.randomBytes(6).toString('hex');
  const randomPassword = crypto.randomBytes(24).toString('hex');
  const passwordHash = await bcrypt.hash(randomPassword, 8);

  const created = await UserModel.create({
    email: `eval+${Date.now()}-${suffix}@twiggy.local`,
    passwordHash,
    name: `Eval User (${input.diet}, ${city})`,
    role: 'eval',
    diet: input.diet,
    allergens: normalizeAllergens(input.allergens ?? []),
    defaultBudget: input.budget ?? 500,
    address: {
      line1: input.address?.trim() || `City Center, ${city}`,
      city,
      lat: input.lat ?? fallbackCoords.lat,
      lng: input.lng ?? fallbackCoords.lng,
    },
  });

  const { token, expiresAt } = await issueToken(created._id.toString(), {
    isEval: true,
    label: 'eval-token',
  });

  return {
    token,
    expiresAt,
    user: toPublicUser(created),
  };
}

export async function verifyBearerToken(rawToken: string): Promise<{
  user: PublicUser;
  tokenHash: string;
  isEval: boolean;
} | null> {
  if (!rawToken.trim()) return null;
  const tokenHash = hashToken(rawToken.trim());
  const session = await SessionTokenModel.findOne({
    tokenHash,
    expiresAt: { $gt: new Date() },
  }).lean();

  if (!session) return null;

  const user = await UserModel.findById(session.userId);
  if (!user) return null;

  return {
    user: toPublicUser(user),
    tokenHash,
    isEval: session.isEval,
  };
}

export async function revokeTokenByHash(tokenHash: string): Promise<void> {
  await SessionTokenModel.deleteOne({ tokenHash });
}

export async function getUserProfile(userId: string): Promise<PublicUser> {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }
  return toPublicUser(user);
}

export interface UpdateProfileInput {
  name?: string;
  diet?: Diet;
  allergens?: string[];
  defaultBudget?: number;
  address?: {
    line1?: string;
    city?: string;
    lat?: number;
    lng?: number;
  };
}

export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<PublicUser> {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }

  if (input.name !== undefined) {
    user.name = input.name.trim();
  }
  if (input.diet !== undefined) {
    user.diet = input.diet;
  }
  if (input.allergens !== undefined) {
    user.allergens = normalizeAllergens(input.allergens);
  }
  if (input.defaultBudget !== undefined) {
    user.defaultBudget = input.defaultBudget;
  }
  if (input.address) {
    const nextCity = input.address.city
      ? normalizeCity(input.address.city)
      : user.address.city;
    const cityChanged =
      input.address.city !== undefined && nextCity !== user.address.city;
    const fallbackCoords = cityChanged ? getCityDefaultCoords(nextCity) : undefined;

    user.address = {
      line1: input.address.line1?.trim() ?? user.address.line1,
      city: nextCity,
      lat: input.address.lat ?? fallbackCoords?.lat ?? user.address.lat,
      lng: input.address.lng ?? fallbackCoords?.lng ?? user.address.lng,
    };
  }

  await user.save();
  return toPublicUser(user);
}
