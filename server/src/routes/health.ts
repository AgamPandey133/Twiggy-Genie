import { Router } from 'express';
import { getDBStatus } from '../config/db.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'twiggy-genie-server',
    database: getDBStatus(),
    timestamp: new Date().toISOString(),
  });
});
