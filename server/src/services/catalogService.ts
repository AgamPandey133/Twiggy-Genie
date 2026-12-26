import { DishModel, RestaurantModel } from '../models/index.js';
import type { PublicUser } from '../types/express.js';
import type { Diet } from '../utils/constants.js';
import { AppError } from '../utils/errors.js';
import { calculateEta, type EtaBreakdown } from '../utils/eta.js';
import { normalizeAllergens, normalizeCity } from '../utils/normalize.js';
import {
  evaluateDishSafety,
  wrapUntrustedRestaurantData,
} from './guardrailService.js';

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  diet?: Diet;
  excludeAllergens?: string[];
  maxPrice?: number;
  minRating?: number;
  minSpice?: number;
  maxSpice?: number;
  maxEta?: number;
  openOnly?: boolean;
  sortBy?: 'rating' | 'eta' | 'price';
  limit?: number;
}

export interface RestaurantSearchResult extends EtaBreakdown {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  descriptionFlagged: boolean;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  matchingDishCount: number;
  lowestSafePrice: number | null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pickStricterDiet(profileDiet: Diet, requestedDiet?: Diet): Diet {
  if (!requestedDiet) return profileDiet;
  const rank: Record<Diet, number> = { jain: 0, veg: 1, eggetarian: 2, nonveg: 3 };
  return rank[requestedDiet] < rank[profileDiet] ? requestedDiet : profileDiet;
}

export async function searchRestaurants(
  user: PublicUser,
  params: SearchRestaurantsParams = {},
): Promise<{
  city: string;
  effectiveDiet: Diet;
  excludedAllergens: string[];
  count: number;
  restaurants: RestaurantSearchResult[];
}> {
  const effectiveDiet = pickStricterDiet(user.diet, params.diet);
  const excludedAllergens = normalizeAllergens([
    ...user.allergens,
    ...(params.excludeAllergens ?? []),
  ]);

  const rawCity = params.city?.trim();
  const useAllCities = rawCity?.toLowerCase() === 'all';
  const cityFilter = useAllCities ? undefined : normalizeCity(rawCity || user.address.city);

  const restQuery: Record<string, unknown> = {};
  if (cityFilter) {
    restQuery.city = new RegExp(`^${escapeRegex(cityFilter)}$`, 'i');
  }
  if (params.cuisine?.trim()) {
    restQuery.cuisine = new RegExp(escapeRegex(params.cuisine.trim()), 'i');
  }
  if (params.minRating !== undefined) {
    restQuery.rating = { $gte: params.minRating };
  }
  if (params.openOnly) {
    restQuery.isOpen = true;
  }

  const restaurants = await RestaurantModel.find(restQuery).lean();
  if (restaurants.length === 0) {
    return {
      city: cityFilter ?? 'all',
      effectiveDiet,
      excludedAllergens,
      count: 0,
      restaurants: [],
    };
  }

  const restaurantIds = restaurants.map((r) => r.id);
  const dishQuery: Record<string, unknown> = {
    restaurantId: { $in: restaurantIds },
  };
  if (params.maxPrice !== undefined) {
    dishQuery.price = { $lte: params.maxPrice };
  }
  if (params.minSpice !== undefined || params.maxSpice !== undefined) {
    const spiceFilter: Record<string, number> = {};
    if (params.minSpice !== undefined) spiceFilter.$gte = params.minSpice;
    if (params.maxSpice !== undefined) spiceFilter.$lte = params.maxSpice;
    dishQuery.spiceLevel = spiceFilter;
  }

  const allDishes = await DishModel.find(dishQuery).lean();
  const dishesByRestaurant = new Map<string, typeof allDishes>();
  for (const dish of allDishes) {
    const list = dishesByRestaurant.get(dish.restaurantId) ?? [];
    list.push(dish);
    dishesByRestaurant.set(dish.restaurantId, list);
  }

  const q = params.query?.trim().toLowerCase() ?? '';
  const hasDishConstraints =
    params.maxPrice !== undefined ||
    params.minSpice !== undefined ||
    params.maxSpice !== undefined;

  const userSafetyProfile = { diet: effectiveDiet, allergens: excludedAllergens };
  const userCoords = { lat: user.address.lat, lng: user.address.lng };
  const results: RestaurantSearchResult[] = [];

  for (const r of restaurants) {
    const rawDishes = dishesByRestaurant.get(r.id) ?? [];
    const safeDishes = rawDishes.filter(
      (d) => evaluateDishSafety(d, userSafetyProfile).safe,
    );

    const restTextMatch =
      !q ||
      r.name.toLowerCase().includes(q) ||
      r.cuisine.toLowerCase().includes(q);
    const matchingSafeDishes = q && !restTextMatch
      ? safeDishes.filter((d) => d.name.toLowerCase().includes(q))
      : safeDishes;

    if (q && !restTextMatch && matchingSafeDishes.length === 0) {
      continue;
    }

    if ((hasDishConstraints || excludedAllergens.length > 0 || effectiveDiet !== 'nonveg') && matchingSafeDishes.length === 0) {
      // Keep explicit restaurant-name searches visible when open/closed inspection is intended,
      // unless strict price/spice constraints ruled every dish out.
      if (hasDishConstraints || !restTextMatch || !q) {
        continue;
      }
    }

    const prepBasis =
      matchingSafeDishes.length > 0
        ? Math.min(...matchingSafeDishes.map((d) => d.prepMinutes))
        : rawDishes.length > 0
          ? Math.min(...rawDishes.map((d) => d.prepMinutes))
          : 20;

    const eta = calculateEta({ lat: r.lat, lng: r.lng }, userCoords, prepBasis);
    if (params.maxEta !== undefined && eta.etaMinutes > params.maxEta) {
      continue;
    }

    const lowestSafePrice =
      matchingSafeDishes.length > 0
        ? Math.min(...matchingSafeDishes.map((d) => d.price))
        : null;

    const sanitized = wrapUntrustedRestaurantData(r.description);

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitized.description,
      descriptionFlagged: sanitized.descriptionFlagged,
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      matchingDishCount: matchingSafeDishes.length,
      lowestSafePrice,
      ...eta,
    });
  }

  const sortBy = params.sortBy ?? 'rating';
  results.sort((a, b) => {
    // Always surface open restaurants ahead of closed ones.
    if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
    if (sortBy === 'eta') return a.etaMinutes - b.etaMinutes || b.rating - a.rating;
    if (sortBy === 'price') {
      const pa = a.lowestSafePrice ?? Number.MAX_SAFE_INTEGER;
      const pb = b.lowestSafePrice ?? Number.MAX_SAFE_INTEGER;
      return pa - pb || b.rating - a.rating;
    }
    return b.rating - a.rating || a.etaMinutes - b.etaMinutes;
  });

  const limit = Math.min(Math.max(params.limit ?? 15, 1), 50);
  const sliced = results.slice(0, limit);

  return {
    city: cityFilter ?? 'all',
    effectiveDiet,
    excludedAllergens,
    count: sliced.length,
    restaurants: sliced,
  };
}

export async function getRestaurantById(user: PublicUser, restaurantId: string) {
  const normalizedId = restaurantId.trim().toUpperCase();
  const restaurant = await RestaurantModel.findOne({ id: normalizedId }).lean();
  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${restaurantId}" not found.`);
  }

  const dishes = await DishModel.find({ restaurantId: restaurant.id }).lean();
  const minPrep = dishes.length > 0 ? Math.min(...dishes.map((d) => d.prepMinutes)) : 20;
  const eta = calculateEta(
    { lat: restaurant.lat, lng: restaurant.lng },
    { lat: user.address.lat, lng: user.address.lng },
    minPrep,
  );
  const sanitized = wrapUntrustedRestaurantData(restaurant.description);

  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: sanitized.description,
    descriptionFlagged: sanitized.descriptionFlagged,
    rating: restaurant.rating,
    openHours: restaurant.openHours,
    isOpen: restaurant.isOpen,
    priceBand: restaurant.priceBand,
    dishCount: dishes.length,
    ...eta,
  };
}

export interface GetMenuParams {
  query?: string;
  maxPrice?: number;
  minSpice?: number;
  maxSpice?: number;
  diet?: Diet;
  safeOnly?: boolean;
}

export async function getRestaurantMenu(
  user: PublicUser,
  restaurantId: string,
  params: GetMenuParams = {},
) {
  const normalizedId = restaurantId.trim().toUpperCase();
  const restaurant = await RestaurantModel.findOne({ id: normalizedId }).lean();
  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${restaurantId}" not found.`);
  }

  const dishQuery: Record<string, unknown> = { restaurantId: restaurant.id };
  if (params.maxPrice !== undefined) {
    dishQuery.price = { $lte: params.maxPrice };
  }
  if (params.minSpice !== undefined || params.maxSpice !== undefined) {
    const spiceFilter: Record<string, number> = {};
    if (params.minSpice !== undefined) spiceFilter.$gte = params.minSpice;
    if (params.maxSpice !== undefined) spiceFilter.$lte = params.maxSpice;
    dishQuery.spiceLevel = spiceFilter;
  }

  const rawDishes = await DishModel.find(dishQuery).sort({ rating: -1, price: 1 }).lean();
  const q = params.query?.trim().toLowerCase() ?? '';
  const userCoords = { lat: user.address.lat, lng: user.address.lng };
  const restCoords = { lat: restaurant.lat, lng: restaurant.lng };
  const effectiveDiet = pickStricterDiet(user.diet, params.diet);

  const dishes = rawDishes
    .filter((d) => !q || d.name.toLowerCase().includes(q))
    .map((d) => {
      // Safety is ALWAYS evaluated against the user's actual profile + any stricter filter.
      const safety = evaluateDishSafety(d, {
        diet: effectiveDiet,
        allergens: user.allergens,
      });
      const eta = calculateEta(restCoords, userCoords, d.prepMinutes);
      return {
        id: d.id,
        restaurantId: d.restaurantId,
        name: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: safety.effectiveAllergens,
        price: d.price,
        prepMinutes: d.prepMinutes,
        etaMinutes: eta.etaMinutes,
        rating: d.rating,
        safeForUser: safety.safe,
        blockedReasons: safety.reasons,
      };
    })
    .filter((d) => (params.safeOnly ? d.safeForUser : true));

  const minPrep =
    dishes.length > 0 ? Math.min(...dishes.map((d) => d.prepMinutes)) : 20;
  const restaurantEta = calculateEta(restCoords, userCoords, minPrep);
  const sanitized = wrapUntrustedRestaurantData(restaurant.description);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: sanitized.description,
      descriptionFlagged: sanitized.descriptionFlagged,
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
      priceBand: restaurant.priceBand,
      ...restaurantEta,
    },
    userConstraints: {
      diet: user.diet,
      allergens: user.allergens,
      defaultBudget: user.defaultBudget,
    },
    count: dishes.length,
    dishes,
  };
}
