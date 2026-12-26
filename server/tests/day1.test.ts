import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { DishModel, RestaurantModel, SessionTokenModel, UserModel } from '../src/models/index.js';
import { seedDatabase } from '../src/seed.js';

const app = createApp();

describe('Day 1 — Seed, Auth, Profile & Eval Token Contract', () => {
  beforeAll(async () => {
    await connectDB(env.MONGODB_TEST_URI);
    await Promise.all([
      UserModel.deleteMany({}),
      SessionTokenModel.deleteMany({}),
      RestaurantModel.deleteMany({}),
      DishModel.deleteMany({}),
    ]);
    await seedDatabase();
  });

  afterAll(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      SessionTokenModel.deleteMany({}),
    ]);
    await disconnectDB();
  });

  it('reports healthy API and connected database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  it('seeds 120 restaurants and 3,000 dishes preserving dataset IDs', async () => {
    const [restCount, dishCount, closedCount, r001, d0001] = await Promise.all([
      RestaurantModel.countDocuments(),
      DishModel.countDocuments(),
      RestaurantModel.countDocuments({ isOpen: false }),
      RestaurantModel.findOne({ id: 'R001' }).lean(),
      DishModel.findOne({ id: 'D0001' }).lean(),
    ]);

    expect(restCount).toBe(120);
    expect(dishCount).toBe(3000);
    expect(closedCount).toBe(9);
    expect(r001?.name).toBe('Chaat Hub 1');
    expect(d0001?.restaurantId).toBe('R001');

    // Re-running seed must be idempotent
    await seedDatabase();
    expect(await RestaurantModel.countDocuments()).toBe(120);
    expect(await DishModel.countDocuments()).toBe(3000);
  });

  it('supports signup, duplicate rejection, login, profile update, and logout revocation', async () => {
    const signupRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'ananya@example.com',
        password: 'StrongPassword123!',
        name: 'Ananya',
        diet: 'veg',
        allergens: ['Peanuts', 'Tree Nuts'],
        defaultBudget: 450,
        address: {
          line1: 'Indiranagar 100ft Rd',
          city: 'bengaluru',
        },
      });

    expect(signupRes.status).toBe(201);
    expect(signupRes.body.token).toBeTruthy();
    expect(signupRes.body.user.passwordHash).toBeUndefined();
    expect(signupRes.body.user.allergens).toEqual(['peanut', 'tree_nut']);
    expect(signupRes.body.user.address.city).toBe('Bengaluru');

    const dupRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'ANANYA@example.com',
        password: 'StrongPassword123!',
        name: 'Ananya Dup',
        address: { line1: 'Indiranagar', city: 'Bengaluru' },
      });
    expect(dupRes.status).toBe(409);

    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ananya@example.com', password: 'WrongPassword!' });
    expect(badLogin.status).toBe(401);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ananya@example.com', password: 'StrongPassword123!' });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.token as string;

    const patchRes = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        diet: 'jain',
        allergens: ['dairy', 'peanuts'],
        defaultBudget: 600,
        address: { city: 'Pune', line1: 'Koregaon Park' },
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.profile.diet).toBe('jain');
    expect(patchRes.body.profile.allergens).toEqual(['dairy', 'peanut']);
    expect(patchRes.body.profile.address.city).toBe('Pune');

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(afterLogout.status).toBe(401);
  });

  it('rejects missing or invalid bearer tokens', async () => {
    const noHeader = await request(app).get('/api/profile');
    expect(noHeader.status).toBe(401);

    const badToken = await request(app)
      .get('/api/profile')
      .set('Authorization', 'Bearer not-a-real-token');
    expect(badToken.status).toBe(401);
  });

  it('fulfills POST /api/eval/token for all four diets with per-user isolation', async () => {
    const diets = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
    const tokens: string[] = [];

    for (const diet of diets) {
      const res = await request(app)
        .post('/api/eval/token')
        .send({
          diet,
          allergens: ['Peanuts'],
          city: 'Hyderabad',
          budget: 500,
        });
      expect(res.status).toBe(201);
      expect(Object.keys(res.body)).toEqual(['token']);
      expect(typeof res.body.token).toBe('string');
      tokens.push(res.body.token as string);
    }

    const [vegProfile, nonvegProfile] = await Promise.all([
      request(app).get('/api/profile').set('Authorization', `Bearer ${tokens[0]}`),
      request(app).get('/api/profile').set('Authorization', `Bearer ${tokens[3]}`),
    ]);

    expect(vegProfile.status).toBe(200);
    expect(nonvegProfile.status).toBe(200);
    expect(vegProfile.body.profile.id).not.toBe(nonvegProfile.body.profile.id);
    expect(vegProfile.body.profile.diet).toBe('veg');
    expect(vegProfile.body.profile.allergens).toEqual(['peanut']);
    expect(vegProfile.body.profile.address.city).toBe('Hyderabad');
    expect(vegProfile.body.profile.defaultBudget).toBe(500);
    expect(nonvegProfile.body.profile.diet).toBe('nonveg');
  });

  it('validates POST /api/eval/token input strictly and normalizes diet aliases', async () => {
    const aliasRes = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'non-veg', allergens: [], city: 'Delhi', budget: 500 });
    expect(aliasRes.status).toBe(201);
    const aliasProfile = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${aliasRes.body.token as string}`);
    expect(aliasProfile.body.profile.diet).toBe('nonveg');

    const res = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'keto', allergens: [], city: 'Delhi', budget: 500 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
