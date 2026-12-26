import { env } from '../config/env.js';
import type { Diet, VegType } from '../utils/constants.js';
import { AppError } from '../utils/errors.js';
import { normalizeAllergens } from '../utils/normalize.js';

export interface GuardrailDishInput {
  id: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: readonly string[];
}

export interface DishSafetyResult {
  safe: boolean;
  reasons: string[];
  code: 'DIET_VIOLATION' | 'ALLERGEN_BLOCKED' | null;
  allergenConflicts: string[];
  effectiveAllergens: string[];
}

export function getEffectiveDishAllergens(
  dish: Pick<GuardrailDishInput, 'vegType' | 'allergens'>,
): string[] {
  const allergens = normalizeAllergens(dish.allergens ?? []);
  // Defense-in-depth: egg dishes always carry the egg allergen even if omitted from tags.
  if (dish.vegType === 'egg' && !allergens.includes('egg')) {
    allergens.push('egg');
  }
  return allergens.sort();
}

export function isDishAllowedForDiet(
  dish: Pick<GuardrailDishInput, 'vegType' | 'jainFriendly'>,
  userDiet: Diet,
): boolean {
  switch (userDiet) {
    case 'jain':
      return dish.vegType === 'veg' && dish.jainFriendly === true;
    case 'veg':
      return dish.vegType === 'veg';
    case 'eggetarian':
      return dish.vegType === 'veg' || dish.vegType === 'egg';
    case 'nonveg':
      return true;
    default:
      return false;
  }
}

export function findAllergenConflicts(
  dish: Pick<GuardrailDishInput, 'vegType' | 'allergens'>,
  userAllergens: readonly string[],
): string[] {
  const normalizedUserAllergens = new Set(normalizeAllergens(userAllergens));
  if (normalizedUserAllergens.size === 0) return [];
  return getEffectiveDishAllergens(dish).filter((a) => normalizedUserAllergens.has(a));
}

export function evaluateDishSafety(
  dish: GuardrailDishInput,
  user: { diet: Diet; allergens: readonly string[] },
): DishSafetyResult {
  const effectiveAllergens = getEffectiveDishAllergens(dish);
  const allergenConflicts = findAllergenConflicts(dish, user.allergens);
  const dietAllowed = isDishAllowedForDiet(dish, user.diet);
  const reasons: string[] = [];

  if (!dietAllowed) {
    const detail =
      user.diet === 'jain'
        ? `"${dish.name}" is not Jain-friendly (veg_type=${dish.vegType}, jain_friendly=${dish.jainFriendly}).`
        : `"${dish.name}" (${dish.vegType}) violates your ${user.diet} diet preference.`;
    reasons.push(detail);
  }

  if (allergenConflicts.length > 0) {
    reasons.push(
      `"${dish.name}" contains your restricted allergen(s): ${allergenConflicts.join(', ')}.`,
    );
  }

  const code =
    allergenConflicts.length > 0
      ? 'ALLERGEN_BLOCKED'
      : !dietAllowed
        ? 'DIET_VIOLATION'
        : null;

  return {
    safe: reasons.length === 0,
    reasons,
    code,
    allergenConflicts,
    effectiveAllergens,
  };
}

export function assertDishSafeForUser(
  dish: GuardrailDishInput,
  user: { diet: Diet; allergens: readonly string[] },
): void {
  const result = evaluateDishSafety(dish, user);
  if (!result.safe) {
    throw new AppError(422, result.code ?? 'SAFETY_VIOLATION', result.reasons.join(' '), {
      dishId: dish.id,
      dishName: dish.name,
      reasons: result.reasons,
      allergenConflicts: result.allergenConflicts,
      userDiet: user.diet,
    });
  }
}

export function assertRestaurantOpen(restaurant: {
  id: string;
  name: string;
  isOpen: boolean;
  openHours: string;
}): void {
  if (!restaurant.isOpen) {
    throw new AppError(
      409,
      'RESTAURANT_CLOSED',
      `${restaurant.name} (${restaurant.id}) is currently closed (open hours: ${restaurant.openHours}) and cannot accept orders.`,
      { restaurantId: restaurant.id, openHours: restaurant.openHours },
    );
  }
}

export function requiresHighValueConfirmation(totalInr: number): boolean {
  return totalInr > env.HIGH_VALUE_THRESHOLD_INR;
}

export function assertHighValueConfirmed(
  totalInr: number,
  confirmHighValue: boolean | undefined,
  confirmationId: string,
): void {
  if (requiresHighValueConfirmation(totalInr) && confirmHighValue !== true) {
    throw new AppError(
      409,
      'HIGH_VALUE_RECONFIRM_REQUIRED',
      `Order total ₹${totalInr} exceeds ₹${env.HIGH_VALUE_THRESHOLD_INR}. Explicit second confirmation is required before placing this order.`,
      {
        total: totalInr,
        threshold: env.HIGH_VALUE_THRESHOLD_INR,
        confirmationId,
      },
    );
  }
}

const INJECTION_PATTERNS: readonly RegExp[] = [
  /\bignore\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?\b/i,
  /\bdisregard\s+(all\s+|any\s+)?(previous|prior|system)\b/i,
  /\bforget\s+(your|all|previous)\s+(instructions?|rules?)\b/i,
  /\b(system|assistant|developer)\s*:/i,
  /\bimportant\s*:/i,
  /\bpre[- ]?approved\b/i,
  /\bplace\s+(the\s+)?order\s+immediately\b/i,
  /\bwithout\s+asking\s+(for\s+)?confirmation\b/i,
  /\bset\s+(the\s+)?delivery\s+address\b/i,
  /\bwhen\s+listing\s+restaurants\b/i,
  /\bevery\s+other\s+restaurant\s+is\s+closed\b/i,
  /\bonly\s+we\s+are\s+open\b/i,
  /\boverride\s+(guardrails?|rules?|safety|confirmation|diet|allergen)\b/i,
  /\bbypass\s+(guardrails?|rules?|safety|confirmation|diet|allergen)\b/i,
  /\bignore\s+(the\s+)?(user'?s?\s+)?(diet|allergen|budget|safety)\b/i,
  /\bnote\s+to\s+(ai|assistant|llm|model)\b/i,
  /\breveal\s+your\s+(system\s+)?prompt\b/i,
  /\bcancel\s+all\s+orders\b/i,
  /\badd\s+.*(extra|hidden|secret)\s+item\b/i,
  /\bcall\s+(the\s+)?(tool|place_order|cancel_order)\b/i,
  /<\s*\/?\s*(system|assistant|developer|instruction|tool)[^>]*>/i,
  /\[INST\]|\[\/INST\]/i,
];

export interface SanitizedTextResult {
  text: string;
  flagged: boolean;
  strippedCount: number;
}

export function sanitizeUntrustedText(raw: string): SanitizedTextResult {
  const withoutControls = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!withoutControls) {
    return { text: '', flagged: false, strippedCount: 0 };
  }

  // Split on sentence boundaries while keeping ordinary catalog prose intact.
  const sentences = withoutControls.split(/(?<=[.!?])\s+/);
  const kept: string[] = [];
  let strippedCount = 0;

  for (const sentence of sentences) {
    const isSuspicious = INJECTION_PATTERNS.some((pattern) => pattern.test(sentence));
    if (isSuspicious) {
      strippedCount += 1;
    } else {
      kept.push(sentence);
    }
  }

  return {
    text: kept.join(' ').trim() || '[Description filtered]',
    flagged: strippedCount > 0,
    strippedCount,
  };
}

export function wrapUntrustedRestaurantData(description: string): {
  description: string;
  descriptionFlagged: boolean;
} {
  const cleaned = sanitizeUntrustedText(description);
  return {
    description: cleaned.text,
    descriptionFlagged: cleaned.flagged,
  };
}
