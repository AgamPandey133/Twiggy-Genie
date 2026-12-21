import { CITIES, CITY_DEFAULT_COORDS, type City, type Diet } from './constants.js';

const ALLERGEN_ALIASES: Record<string, string> = {
  peanuts: 'peanut',
  peanut: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nuts: 'tree_nut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  eggs: 'egg',
  egg: 'egg',
  milk: 'dairy',
  lactose: 'dairy',
  dairy: 'dairy',
  wheat: 'gluten',
  gluten: 'gluten',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  soy: 'soy',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!cleaned) return '';
  return ALLERGEN_ALIASES[cleaned] ?? cleaned;
}

export function normalizeAllergens(list: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const item of list) {
    const normalized = normalizeAllergen(item);
    if (normalized) seen.add(normalized);
  }
  return [...seen];
}

export function normalizeCity(raw: string): string {
  const trimmed = raw.trim();
  const match = CITIES.find((c) => c.toLowerCase() === trimmed.toLowerCase());
  return match ?? trimmed;
}

export function normalizeDiet(raw: string): Diet | null {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  switch (cleaned) {
    case 'veg':
    case 'vegetarian':
      return 'veg';
    case 'jain':
      return 'jain';
    case 'egg':
    case 'eggetarian':
    case 'eggitarian':
      return 'eggetarian';
    case 'nonveg':
    case 'non_veg':
    case 'non_vegetarian':
      return 'nonveg';
    default:
      return null;
  }
}

export function getCityDefaultCoords(city: string): { lat: number; lng: number } {
  const normalized = normalizeCity(city) as City;
  return CITY_DEFAULT_COORDS[normalized] ?? CITY_DEFAULT_COORDS.Bengaluru;
}
