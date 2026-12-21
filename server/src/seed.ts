import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { DishModel, RestaurantModel, UserModel } from './models/index.js';
import { getCityDefaultCoords, normalizeAllergens } from './utils/normalize.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DATASET_DIR = path.resolve(__dirname, '../../data/twiggy_genie_v1');

export async function seedDatabase(datasetDir: string = DEFAULT_DATASET_DIR): Promise<{
  restaurants: number;
  dishes: number;
  demoUsers: number;
}> {
  const [rawRestaurantsJson, rawDishesJson] = await Promise.all([
    fs.readFile(path.join(datasetDir, 'restaurants.json'), 'utf8'),
    fs.readFile(path.join(datasetDir, 'dishes.json'), 'utf8'),
  ]);

  const rawRestaurants = JSON.parse(rawRestaurantsJson) as RawRestaurant[];
  const rawDishes = JSON.parse(rawDishesJson) as RawDish[];

  const restaurantOps = rawRestaurants.map((r) => ({
    updateOne: {
      filter: { id: r.id },
      update: {
        $set: {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          location: {
            type: 'Point' as const,
            coordinates: [r.lng, r.lat],
          },
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        },
      },
      upsert: true,
    },
  }));

  const dishOps = rawDishes.map((d) => ({
    updateOne: {
      filter: { id: d.id },
      update: {
        $set: {
          id: d.id,
          restaurantId: d.restaurant_id,
          name: d.name,
          vegType: d.veg_type,
          jainFriendly: d.jain_friendly,
          spiceLevel: d.spice_level,
          allergens: normalizeAllergens(d.allergens ?? []),
          price: d.price,
          prepMinutes: d.prep_minutes,
          rating: d.rating,
        },
      },
      upsert: true,
    },
  }));

  await RestaurantModel.bulkWrite(restaurantOps, { ordered: false });
  await DishModel.bulkWrite(dishOps, { ordered: false });

  let demoUsers = 0;
  if (env.SEED_DEMO_USERS) {
    const passwordHash = await bcrypt.hash(env.DEMO_USER_PASSWORD, 10);
    const demos = [
      {
        email: 'demo.veg@twiggy.local',
        name: 'Aarav (Demo Veg)',
        diet: 'veg' as const,
        allergens: ['peanut'],
        defaultBudget: 500,
        city: 'Bengaluru',
        line1: 'MG Road, Bengaluru',
      },
      {
        email: 'demo.nonveg@twiggy.local',
        name: 'Meera (Demo Non-Veg)',
        diet: 'nonveg' as const,
        allergens: [] as string[],
        defaultBudget: 800,
        city: 'Mumbai',
        line1: 'Bandra West, Mumbai',
      },
    ];

    for (const demo of demos) {
      const coords = getCityDefaultCoords(demo.city);
      await UserModel.updateOne(
        { email: demo.email },
        {
          $setOnInsert: {
            email: demo.email,
            passwordHash,
            name: demo.name,
            role: 'user',
            diet: demo.diet,
            allergens: demo.allergens,
            defaultBudget: demo.defaultBudget,
            address: {
              line1: demo.line1,
              city: demo.city,
              lat: coords.lat,
              lng: coords.lng,
            },
          },
        },
        { upsert: true },
      );
      demoUsers += 1;
    }
  }

  return {
    restaurants: rawRestaurants.length,
    dishes: rawDishes.length,
    demoUsers,
  };
}

const isCli =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  (async () => {
    try {
      await connectDB();
      const result = await seedDatabase();
      console.log(
        `Seeded ${result.restaurants} restaurants, ${result.dishes} dishes, ${result.demoUsers} demo users.`,
      );
    } catch (err) {
      console.error('Seed failed:', err);
      process.exitCode = 1;
    } finally {
      await disconnectDB();
    }
  })();
}
