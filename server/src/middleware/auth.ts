import type { NextFunction, Request, Response } from 'express';
import { verifyBearerToken } from '../services/authService.js';
import { AppError } from '../utils/errors.js';

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Missing or malformed Bearer token.');
    }

    const verified = await verifyBearerToken(token);
    if (!verified) {
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired Bearer token.');
    }

    req.user = verified.user;
    req.tokenHash = verified.tokenHash;
    req.rawToken = token;
    req.isEvalToken = verified.isEval;
    next();
  } catch (err) {
    next(err);
  }
}
