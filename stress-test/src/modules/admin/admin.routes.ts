import { Router } from 'express';
import adminController from './AdminController';
import { authenticate, authorize } from '../../middleware/auth';

const router = Router();

router.get('/dashboard', authenticate, authorize('admin'), adminController.getDashboard.bind(adminController));
router.get('/analytics/sales', authenticate, authorize('admin'), adminController.getSalesMetrics.bind(adminController));
router.get('/analytics/users', authenticate, authorize('admin'), adminController.getUserMetrics.bind(adminController));
router.get('/analytics/products', authenticate, authorize('admin'), adminController.getProductMetrics.bind(adminController));
router.get('/users', authenticate, authorize('admin'), adminController.getAllUsers.bind(adminController));
router.put('/users/:userId/role', authenticate, authorize('admin'), adminController.updateUserRole.bind(adminController));
router.post('/users/:userId/deactivate', authenticate, authorize('admin'), adminController.deactivateUser.bind(adminController));
router.get('/health', authenticate, authorize('admin'), adminController.getSystemHealth.bind(adminController));

export default router;
