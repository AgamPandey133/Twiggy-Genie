import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRouter } from './routes/auth.js';
import { cartRouter } from './routes/cart.js';
import { chatRouter } from './routes/chat.js';
import { evalRouter } from './routes/eval.js';
import { healthRouter } from './routes/health.js';
import { mcpRouter } from './routes/mcp.js';
import { ordersRouter } from './routes/orders.js';
import { profileRouter } from './routes/profile.js';
import { restaurantsRouter } from './routes/restaurants.js';

export function createApp(): express.Express {
  const app = express();

  const allowedOrigins = env.CLIENT_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      exposedHeaders: ['Mcp-Session-Id'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/eval', evalRouter);
  app.use('/api/restaurants', restaurantsRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/mcp', mcpRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
