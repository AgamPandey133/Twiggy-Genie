import type { Diet } from '../utils/constants.js';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'eval';
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
  address: {
    line1: string;
    city: string;
    lat: number;
    lng: number;
  };
  createdAt?: Date;
  updatedAt?: Date;
}

declare global {
  namespace Express {
    interface Request {
      user?: PublicUser;
      tokenHash?: string;
      rawToken?: string;
      isEvalToken?: boolean;
    }
  }
}

export {};
