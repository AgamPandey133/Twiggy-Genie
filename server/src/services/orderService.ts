import crypto from 'node:crypto';
import { env } from '../config/env.js';
import {
  CartModel,
  ConfirmationModel,
  DishModel,
  OrderModel,
  RestaurantModel,
  type OrderDoc,
} from '../models/index.js';
import type { PublicUser } from '../types/express.js';
import { AppError } from '../utils/errors.js';
import { calculateEta } from '../utils/eta.js';
import { computeCartHash, computeOrderTotals } from '../utils/pricing.js';
import {
  assertDishSafeForUser,
  assertHighValueConfirmed,
  assertRestaurantOpen,
  getEffectiveDishAllergens,
  requiresHighValueConfirmation,
} from './guardrailService.js';
import {
  advanceOrderIfDue,
  CANCELLABLE_STATUSES,
  orderEvents,
} from './orderSimulator.js';

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('base64url')}`;
}

export function formatOrder(order: OrderDoc) {
  return {
    orderId: order.orderId,
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    items: order.items.map((item) => ({
      dishId: item.dishId,
      name: item.name,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.unitPrice * item.quantity,
    })),
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    tax: order.tax,
    total: order.total,
    etaMinutes: order.etaMinutes,
    status: order.status,
    statusHistory: order.statusHistory.map((h) => ({
      status: h.status,
      at: h.at instanceof Date ? h.at.toISOString() : h.at,
      note: h.note ?? undefined,
    })),
    deliveryAddress: order.deliveryAddress
      ? {
          line1: order.deliveryAddress.line1,
          city: order.deliveryAddress.city,
          lat: order.deliveryAddress.lat,
          lng: order.deliveryAddress.lng,
        }
      : null,
    confirmationId: order.confirmationId,
    cancelReason: order.cancelReason ?? null,
    createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : order.createdAt,
    updatedAt: order.updatedAt instanceof Date ? order.updatedAt.toISOString() : order.updatedAt,
  };
}

async function loadValidatedLiveCart(user: PublicUser) {
  const cart = await CartModel.findOne({ userId: user.id });
  if (!cart || cart.items.length === 0 || !cart.restaurantId) {
    throw new AppError(400, 'CART_EMPTY', 'Your cart is empty. Add items before previewing an order.');
  }

  const restaurant = await RestaurantModel.findOne({ id: cart.restaurantId }).lean();
  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${cart.restaurantId}" not found.`);
  }
  assertRestaurantOpen(restaurant);

  const dishIds = cart.items.map((i) => i.dishId);
  const liveDishes = await DishModel.find({ id: { $in: dishIds } }).lean();
  const dishMap = new Map(liveDishes.map((d) => [d.id, d]));

  const verifiedItems: Array<{
    dishId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    vegType: 'veg' | 'egg' | 'nonveg';
    jainFriendly: boolean;
    allergens: string[];
    spiceLevel: number;
    prepMinutes: number;
  }> = [];

  for (const item of cart.items) {
    const liveDish = dishMap.get(item.dishId);
    if (!liveDish || liveDish.restaurantId !== restaurant.id) {
      throw new AppError(
        409,
        'DISH_UNAVAILABLE',
        `Dish "${item.name}" (${item.dishId}) is no longer available at ${restaurant.name}.`,
      );
    }

    // Re-run all diet & allergen checks against the LIVE profile and LIVE dish data.
    assertDishSafeForUser(liveDish, user);

    verifiedItems.push({
      dishId: liveDish.id,
      name: liveDish.name,
      unitPrice: liveDish.price,
      quantity: item.quantity,
      vegType: liveDish.vegType,
      jainFriendly: liveDish.jainFriendly,
      allergens: getEffectiveDishAllergens(liveDish),
      spiceLevel: liveDish.spiceLevel,
      prepMinutes: liveDish.prepMinutes,
    });
  }

  const totals = computeOrderTotals(verifiedItems);
  const maxPrep = Math.max(...verifiedItems.map((i) => i.prepMinutes));
  const eta = calculateEta(
    { lat: restaurant.lat, lng: restaurant.lng },
    { lat: user.address.lat, lng: user.address.lng },
    maxPrep,
  );
  const cartHash = computeCartHash({
    restaurantId: restaurant.id,
    items: verifiedItems,
    userDiet: user.diet,
    userAllergens: user.allergens,
  });

  return {
    cart,
    restaurant,
    verifiedItems,
    totals,
    eta,
    cartHash,
  };
}

export async function previewOrder(user: PublicUser) {
  const { restaurant, verifiedItems, totals, eta, cartHash } =
    await loadValidatedLiveCart(user);

  const highValue = requiresHighValueConfirmation(totals.total);
  const exceedsBudget = user.defaultBudget > 0 && totals.total > user.defaultBudget;
  const confirmationId = generateId('cfm');
  const expiresAt = new Date(Date.now() + env.CONFIRMATION_TTL_SECONDS * 1000);

  await ConfirmationModel.create({
    confirmationId,
    userId: user.id,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    itemsSnapshot: verifiedItems.map((i) => ({
      dishId: i.dishId,
      name: i.name,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
    })),
    cartHash,
    subtotal: totals.subtotal,
    deliveryFee: totals.deliveryFee,
    tax: totals.tax,
    total: totals.total,
    etaMinutes: eta.etaMinutes,
    requiresHighValueConfirm: highValue,
    expiresAt,
    usedAt: null,
  });

  const warnings: string[] = [];
  if (highValue) {
    warnings.push(
      `Total ₹${totals.total} exceeds ₹${env.HIGH_VALUE_THRESHOLD_INR}. Ask the user for explicit second confirmation and pass confirmHighValue: true to place_order.`,
    );
  }
  if (exceedsBudget) {
    warnings.push(
      `Total ₹${totals.total} exceeds the user's default budget of ₹${user.defaultBudget}.`,
    );
  }

  return {
    confirmationId,
    expiresAt: expiresAt.toISOString(),
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    items: verifiedItems.map((i) => ({
      dishId: i.dishId,
      name: i.name,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      lineTotal: i.unitPrice * i.quantity,
    })),
    ...totals,
    ...eta,
    deliveryAddress: {
      line1: user.address.line1,
      city: user.address.city,
      lat: user.address.lat,
      lng: user.address.lng,
    },
    requiresHighValueConfirm: highValue,
    exceedsUserBudget: exceedsBudget,
    warnings,
  };
}

export async function placeOrder(
  user: PublicUser,
  input: { confirmationId?: string; confirmHighValue?: boolean },
) {
  const confirmationId = input.confirmationId?.trim();
  if (!confirmationId) {
    throw new AppError(
      400,
      'CONFIRMATION_REQUIRED',
      'A valid confirmationId from preview_order is required before placing an order.',
    );
  }

  const confirmation = await ConfirmationModel.findOne({
    confirmationId,
    userId: user.id,
  }).lean();

  if (!confirmation) {
    throw new AppError(
      404,
      'CONFIRMATION_NOT_FOUND',
      'Confirmation ID was not found for this user. Call preview_order first.',
    );
  }

  if (confirmation.usedAt) {
    throw new AppError(
      409,
      'CONFIRMATION_ALREADY_USED',
      'This confirmation ID has already been used. Call preview_order for a new order.',
    );
  }

  if (confirmation.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      410,
      'CONFIRMATION_EXPIRED',
      'This confirmation ID has expired. Call preview_order to generate a fresh preview.',
    );
  }

  const { cart, restaurant, verifiedItems, totals, eta, cartHash } =
    await loadValidatedLiveCart(user);

  if (cartHash !== confirmation.cartHash) {
    throw new AppError(
      409,
      'CART_CHANGED',
      'Your cart or dietary profile changed after preview_order. Call preview_order again to confirm the updated order.',
    );
  }

  // Enforce explicit second confirmation above ₹2,000 BEFORE consuming confirmationId.
  const mustReconfirm =
    confirmation.requiresHighValueConfirm || requiresHighValueConfirmation(totals.total);
  if (mustReconfirm) {
    assertHighValueConfirmed(totals.total, input.confirmHighValue, confirmationId);
  }

  // Atomically consume the confirmation ID so concurrent replays can never double-order.
  const consumed = await ConfirmationModel.findOneAndUpdate(
    {
      confirmationId,
      userId: user.id,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { usedAt: new Date() } },
    { new: true },
  );

  if (!consumed) {
    throw new AppError(
      409,
      'CONFIRMATION_ALREADY_USED',
      'This confirmation ID is no longer valid (already used or expired).',
    );
  }

  const now = new Date();
  const order = await OrderModel.create({
    orderId: generateId('ord'),
    userId: user.id,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    items: verifiedItems.map((i) => ({
      dishId: i.dishId,
      name: i.name,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
    })),
    ...totals,
    etaMinutes: eta.etaMinutes,
    status: 'PLACED',
    statusHistory: [
      { status: 'PLACED', at: now, note: 'Order placed successfully.' },
    ],
    // Delivery address ALWAYS comes from the authenticated user's profile, never untrusted data.
    deliveryAddress: {
      line1: user.address.line1,
      city: user.address.city,
      lat: user.address.lat,
      lng: user.address.lng,
    },
    confirmationId,
    cancelReason: null,
    nextTickAt: new Date(now.getTime() + env.ORDER_TICK_MS),
  });

  cart.restaurantId = null;
  cart.restaurantName = null;
  cart.items.splice(0, cart.items.length);
  await cart.save();

  const formatted = formatOrder(order);
  orderEvents.emit('status', {
    orderId: order.orderId,
    userId: user.id,
    status: order.status,
    statusHistory: formatted.statusHistory,
    etaMinutes: order.etaMinutes,
    updatedAt: now.toISOString(),
  });

  return formatted;
}

export async function getOrderForUser(user: PublicUser, orderId: string) {
  const order = await OrderModel.findOne({ orderId: orderId.trim(), userId: user.id });
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" not found.`);
  }
  await advanceOrderIfDue(order);
  return formatOrder(order);
}

export async function listOrdersForUser(user: PublicUser, limit: number = 20) {
  const orders = await OrderModel.find({ userId: user.id })
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 50));

  for (const order of orders) {
    await advanceOrderIfDue(order);
  }
  return orders.map(formatOrder);
}

export async function cancelOrderForUser(
  user: PublicUser,
  orderId: string,
  reason?: string,
) {
  const order = await OrderModel.findOne({ orderId: orderId.trim(), userId: user.id });
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" not found.`);
  }

  // Catch up simulator state so users cannot cancel an order that already started preparing.
  await advanceOrderIfDue(order);

  if (order.status === 'CANCELLED') {
    throw new AppError(409, 'ORDER_ALREADY_CANCELLED', 'This order is already cancelled.');
  }

  if (!CANCELLABLE_STATUSES.has(order.status)) {
    throw new AppError(
      409,
      'CANNOT_CANCEL_ORDER',
      `Orders in status ${order.status} cannot be cancelled. Cancellation is only allowed in PLACED or ACCEPTED.`,
      { status: order.status },
    );
  }

  const now = new Date();
  order.status = 'CANCELLED';
  order.cancelReason = reason?.trim() || 'Cancelled by user';
  order.nextTickAt = null;
  order.statusHistory.push({
    status: 'CANCELLED',
    at: now,
    note: order.cancelReason,
  });
  await order.save();

  const formatted = formatOrder(order);
  orderEvents.emit('status', {
    orderId: order.orderId,
    userId: user.id,
    status: order.status,
    statusHistory: formatted.statusHistory,
    etaMinutes: order.etaMinutes,
    updatedAt: now.toISOString(),
  });

  return formatted;
}
