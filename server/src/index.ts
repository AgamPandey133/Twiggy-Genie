import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { startOrderSimulator, stopOrderSimulator } from './services/orderSimulator.js';

async function main(): Promise<void> {
  await connectDB();
  startOrderSimulator();
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    console.log(`Twiggy Genie server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    stopOrderSimulator();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
