import { Router } from 'express';
import cartController from './CartController';
import { authenticate } from '../../middleware/auth';

const router = Router();

router.get('/', cartController.getCart.bind(cartController));
router.post('/items', cartController.addItem.bind(cartController));
router.put('/items/:itemId', cartController.updateItem.bind(cartController));
router.delete('/items/:itemId', cartController.removeItem.bind(cartController));
router.delete('/', cartController.clearCart.bind(cartController));
router.get('/summary', cartController.getSummary.bind(cartController));
router.post('/merge', authenticate, cartController.mergeCart.bind(cartController));
router.post('/discount', authenticate, cartController.applyDiscount.bind(cartController));
router.get('/discount/validate/:code', cartController.validateDiscount.bind(cartController));
router.get('/shipping', cartController.getShippingMethods.bind(cartController));
router.get('/tax', cartController.getTaxRate.bind(cartController));

export default router;
