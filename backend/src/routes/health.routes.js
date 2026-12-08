import { checkSupabaseHealth } from '../config/supabase.js';
import { Router } from 'express';
import { getHealthStatus } from '../controllers/health.controller.js';

const router = Router();

router.get('/', getHealthStatus);

router.get('/ready', async (_req, res) => {
  const state = await checkSupabaseHealth();
  res.status(state.tableReady ? 200 : 503).json({ ready: state.tableReady, database: state });
});

export default router;
