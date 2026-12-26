import { CartModel, DishModel, RestaurantModel } from '../models/index.js';
import type { PublicUser } from '../types/express.js';
import { AppError } from '../utils/errors.js';
import { calculateEta } from '../utils/eta.js';
import { computeOrderTotals } from '../utils/pricing.js';
import {
  assertDishSafeForUser,
  assertRestaurantOpen,
  getEffectiveDishAllergens,
  requiresHighValueConfirmation,
} from './guardrailService.js';

export interface FormattedCart {
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantOpen: boolean | null;
  items: Array<{
    dishId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
    spiceLevel: number;
    prepMinutes: number;
  }>;
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  tax: number;
  total: number;
  etaMinutes: number | null;
  distanceKm: number | null;
  requiresHighValueConfirm: boolean;
  exceedsUserBudget: boolean;
  updatedAt: Date | null;
}

export async function formatCart(user: PublicUser): Promise<FormattedCart> {
  const cart = await CartModel.findOne({ userId: user.id }).lean();
  if (!cart || cart.items.length === 0 || !cart.restaurantId) {
    return {
      restaurantId: null,
      restaurantName: null,
      restaurantOpen: null,
      items: [],
      itemCount: 0,
      subtotal: 0,
      deliveryFee: 0,
      tax: 0,
      total: 0,
      etaMinutes: null,
      distanceKm: null,
      requiresHighValueConfirm: false,
      exceedsUserBudget: false,
      updatedAt: cart?.updatedAt ?? null,
    };
  }

  const restaurant = await RestaurantModel.findOne({ id: cart.restaurantId }).lean();
  const totals = computeOrderTotals(cart.items);
  const maxPrep = Math.max(...cart.items.map((i) => i.prepMinutes));
  const eta = restaurant
    ? calculateEta(
        { lat: restaurant.lat, lng: restaurant.lng },
        { lat: user.address.lat, lng: user.address.lng },
        maxPrep,
      )
    : null;

  return {
    restaurantId: cart.restaurantId,
    restaurantName: restaurant?.name ?? cart.restaurantName ?? null,
    restaurantOpen: restaurant?.isOpen ?? null,
    items: cart.items.map((item) => ({
      dishId: item.dishId,
      name: item.name,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.unitPrice * item.quantity,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
      allergens: [...item.allergens],
      spiceLevel: item.spiceLevel,
      prepMinutes: item.prepMinutes,
    })),
    itemCount: cart.items.reduce((sum, i) => sum + i.quantity, 0),
    ...totals,
    etaMinutes: eta?.etaMinutes ?? null,
    distanceKm: eta?.distanceKm ?? null,
    requiresHighValueConfirm: requiresHighValueConfirmation(totals.total),
    exceedsUserBudget: user.defaultBudget > 0 && totals.total > user.defaultBudget,
    updatedAt: cart.updatedAt ?? null,
  };
}

export async function addToCart(
  user: PublicUser,
  input: { dishId: string; quantity?: number; replaceCart?: boolean },
): Promise<FormattedCart> {
  const quantity = input.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.');
  }

  const dish = await DishModel.findOne({ id: input.dishId.trim().toUpperCase() }).lean();
  if (!dish) {
    throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${input.dishId}" not found.`);
  }

  const restaurant = await RestaurantModel.findOne({ id: dish.restaurantId }).lean();
  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${dish.restaurantId}" not found.`);
  }

  // Hard M5 guardrails enforced in code BEFORE touching the cart.
  assertRestaurantOpen(restaurant);
  assertDishSafeForUser(dish, user);

  let cart = await CartModel.findOne({ userId: user.id });
  if (!cart) {
    cart = new CartModel({
      userId: user.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      items: [],
    });
  }

  if (
    cart.items.length > 0 &&
    input.replaceCart
  ) {
    cart.items.splice(0, cart.items.length);
  } else if (
    cart.restaurantId &&
    cart.items.length > 0 &&
    cart.restaurantId !== restaurant.id
  ) {
    throw new AppError(
      409,
      'RESTAURANT_MISMATCH',
      `Your cart already contains items from ${cart.restaurantName ?? cart.restaurantId}. Clear your cart or pass replaceCart: true to order from ${restaurant.name}.`,
      {
        currentRestaurantId: cart.restaurantId,
        currentRestaurantName: cart.restaurantName,
        requestedRestaurantId: restaurant.id,
        requestedRestaurantName: restaurant.name,
      },
    );
  }

  cart.restaurantId = restaurant.id;
  cart.restaurantName = restaurant.name;

  const existing = cart.items.find((i) => i.dishId === dish.id);
  const effectiveAllergens = getEffectiveDishAllergens(dish);
  if (existing) {
    const nextQty = existing.quantity + quantity;
    if (nextQty > 50) {
      throw new AppError(400, 'INVALID_QUANTITY', 'Maximum quantity per dish is 50.');
    }
    existing.quantity = nextQty;
    existing.unitPrice = dish.price;
    existing.allergens = effectiveAllergens;
  } else {
    cart.items.push({
      dishId: dish.id,
      name: dish.name,
      unitPrice: dish.price,
      quantity,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: effectiveAllergens,
      spiceLevel: dish.spiceLevel,
      prepMinutes: dish.prepMinutes,
    });
  }

  await cart.save();
  return formatCart(user);
}

export async function updateCartItemQuantity(
  user: PublicUser,
  dishId: string,
  quantity: number,
): Promise<FormattedCart> {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Quantity must be an integer between 0 and 50.');
  }

  const cart = await CartModel.findOne({ userId: user.id });
  if (!cart || cart.items.length === 0) {
    throw new AppError(404, 'ITEM_NOT_IN_CART', `Dish "${dishId}" is not in your cart.`);
  }

  const normalizedDishId = dishId.trim().toUpperCase();
  const idx = cart.items.findIndex((i) => i.dishId === normalizedDishId);
  if (idx === -1) {
    throw new AppError(404, 'ITEM_NOT_IN_CART', `Dish "${dishId}" is not in your cart.`);
  }

  if (quantity === 0) {
    cart.items.splice(idx, 1);
    if (cart.items.length === 0) {
      cart.restaurantId = null;
      cart.restaurantName = null;
    }
    await cart.save();
    return formatCart(user);
  }

  const dish = await DishModel.findOne({ id: normalizedDishId }).lean();
  if (!dish) {
    throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${dishId}" not found.`);
  }
  const restaurant = await RestaurantModel.findOne({ id: dish.restaurantId }).lean();
  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${dish.restaurantId}" not found.`);
  }

  // Re-check restaurant open + safety whenever quantity is updated upward or kept.
  assertRestaurantOpen(restaurant);
  assertDishSafeForUser(dish, user);

  cart.items[idx].quantity = quantity;
  cart.items[idx].unitPrice = dish.price;
  cart.items[idx].allergens = getEffectiveDishAllergens(dish);
  await cart.save();

  return formatCart(user);
}

export async function removeCartItem(
  user: PublicUser,
  dishId: string,
): Promise<FormattedCart> {
  return updateCartItemQuantity(user, dishId, 0);
}

export async function clearCart(user: PublicUser): Promise<FormattedCart> {
  await CartModel.findOneAndUpdate(
    { userId: user.id },
    { $set: { restaurantId: null, restaurantName: null, items: [] } },
    { upsert: true },
  );
  return formatCart(user);
}
