import crypto from 'node:crypto';
import type { Diet } from './constants.js';
import { normalizeAllergens } from './normalize.js';

export const DELIVERY_FEE_INR = 25;
export const FREE_DELIVERY_THRESHOLD_INR = 499;
export const GST_RATE = 0.05;

export interface PricedItem {
  dishId: string;
  unitPrice: number;
  quantity: number;
}

export interface OrderTotals {
  subtotal: number;
  deliveryFee: number;
  tax: number;
  total: number;
}

export function computeOrderTotals(items: readonly PricedItem[]): OrderTotals {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  if (subtotal <= 0) {
    return { subtotal: 0, deliveryFee: 0, tax: 0, total: 0 };
  }
  const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD_INR ? 0 : DELIVERY_FEE_INR;
  const tax = Math.round(subtotal * GST_RATE);
  const total = subtotal + deliveryFee + tax;
  return { subtotal, deliveryFee, tax, total };
}

export function computeCartHash(params: {
  restaurantId: string;
  items: readonly PricedItem[];
  userDiet: Diet;
  userAllergens: readonly string[];
}): string {
  const canonical = {
    restaurantId: params.restaurantId,
    items: [...params.items]
      .map((i) => ({ dishId: i.dishId, quantity: i.quantity, unitPrice: i.unitPrice }))
      .sort((a, b) => a.dishId.localeCompare(b.dishId)),
    userDiet: params.userDiet,
    userAllergens: [...normalizeAllergens(params.userAllergens)].sort(),
  };

  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
