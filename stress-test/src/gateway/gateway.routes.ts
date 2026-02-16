import { Router } from 'express';
import { ApiGateway } from './ApiGateway';

const router = Router();
const gateway = new ApiGateway();

router.get('/health', (req, res) => {
  res.json(gateway.getHealthStatus());
});

router.get('/metrics', (req, res) => {
  res.json(gateway.getMetrics());
});

export default router;
