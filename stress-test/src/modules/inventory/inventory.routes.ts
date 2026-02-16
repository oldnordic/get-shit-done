import { Router } from 'express';
import inventoryController from './InventoryController';
import { authenticate, authorize } from '../../middleware/auth';

const router = Router();

router.post('/inventory', authenticate, authorize('admin'), inventoryController.createInventory.bind(inventoryController));
router.get('/inventory/product/:productId', authenticate, inventoryController.getInventory.bind(inventoryController));
router.post('/inventory/adjust', authenticate, authorize('admin'), inventoryController.adjustStock.bind(inventoryController));
router.post('/inventory/reserve', authenticate, inventoryController.reserveStock.bind(inventoryController));
router.post('/inventory/release/:reservationId', authenticate, inventoryController.releaseReservation.bind(inventoryController));
router.post('/inventory/confirm-sale', authenticate, inventoryController.confirmSale.bind(inventoryController));
router.post('/inventory/return', authenticate, authorize('admin'), inventoryController.processReturn.bind(inventoryController));
router.get('/inventory/availability/:productId', inventoryController.checkAvailability.bind(inventoryController));
router.get('/inventory/alerts/low-stock', authenticate, authorize('admin'), inventoryController.getLowStockAlerts.bind(inventoryController));
router.get('/inventory/levels', authenticate, authorize('admin'), inventoryController.getAllStockLevels.bind(inventoryController));
router.get('/inventory/transactions/:productId', authenticate, authorize('admin'), inventoryController.getTransactions.bind(inventoryController));
router.post('/inventory/clean-expired', authenticate, authorize('admin'), inventoryController.cleanExpiredReservations.bind(inventoryController));

export default router;
