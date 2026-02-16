import { Router } from 'express';
import orderController from './OrderController';
import { authenticate, authorize } from '../../middleware/auth';

const router = Router();

router.post('/checkout', authenticate, orderController.checkout.bind(orderController));
router.post('/calculate-total', authenticate, orderController.calculateOrderTotal.bind(orderController));

router.post('/orders', authenticate, orderController.createOrder.bind(orderController));
router.get('/orders', authenticate, orderController.getUserOrders.bind(orderController));
router.get('/orders/history', authenticate, orderController.getOrderHistory.bind(orderController));
router.get('/orders/statistics', authenticate, authorize('admin'), orderController.getOrderStatistics.bind(orderController));
router.get('/orders/status/:status', authenticate, authorize('admin'), orderController.getOrdersByStatus.bind(orderController));
router.get('/orders/:id', authenticate, orderController.getOrder.bind(orderController));
router.get('/orders/number/:orderNumber', authenticate, orderController.getOrderByNumber.bind(orderController));
router.put('/orders/:id/status', authenticate, authorize('admin'), orderController.updateOrderStatus.bind(orderController));
router.post('/orders/:id/cancel', authenticate, orderController.cancelOrder.bind(orderController));
router.post('/orders/:id/refund', authenticate, authorize('admin'), orderController.refundOrder.bind(orderController));

export default router;
