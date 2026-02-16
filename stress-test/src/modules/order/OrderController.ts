import { Request, Response } from 'express';
import { OrderService } from './OrderService';
import { CheckoutService } from './CheckoutService';
import { OrderStatus } from './Order';

const orderService = new OrderService();
const checkoutService = new CheckoutService();

export class OrderController {
  async createOrder(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const result = await orderService.createOrder({
        ...req.body,
        userId,
      });

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(201).json(result.data);
    } catch (error) {
      console.error('Create order error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getOrder(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const userId = (req as any).user?.userId;

      const result = await orderService.getOrder(id);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      if (result.data.userId !== userId && (req as any).user?.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get order error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getOrderByNumber(req: Request, res: Response): Promise<void> {
    try {
      const { orderNumber } = req.params;
      const userId = (req as any).user?.userId;

      const result = await orderService.getOrderByOrderNumber(orderNumber);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      if (result.data.userId !== userId && (req as any).user?.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get order by number error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getUserOrders(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;

      const result = await orderService.getUserOrders(userId, limit, offset);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get user orders error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getOrderHistory(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const result = await orderService.getOrderHistory(userId);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get order history error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async updateOrderStatus(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { status } = req.body;

      const result = await orderService.updateOrderStatus(id, status);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Update order status error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async cancelOrder(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const userId = (req as any).user?.userId;
      const { reason } = req.body;

      const result = await orderService.cancelOrder(id, userId, reason);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Cancel order error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async refundOrder(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { amount, reason } = req.body;

      const result = await orderService.refundOrder(id, amount, reason);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Refund order error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getOrdersByStatus(req: Request, res: Response): Promise<void> {
    try {
      const { status } = req.params;
      const limit = parseInt(req.query.limit as string) || 100;
      const offset = parseInt(req.query.offset as string) || 0;

      if (!Object.values(OrderStatus).includes(status as OrderStatus)) {
        res.status(400).json({ error: 'Invalid status' });
        return;
      }

      const result = await orderService.getOrdersByStatus(status as OrderStatus, limit, offset);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get orders by status error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getOrderStatistics(req: Request, res: Response): Promise<void> {
    try {
      const result = await orderService.getOrderStatistics();

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get order statistics error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async checkout(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const sessionId = req.headers['x-session-id'] as string | undefined;

      const result = await checkoutService.checkout({
        ...req.body,
        userId,
        sessionId,
      });

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(201).json(result.data);
    } catch (error) {
      console.error('Checkout error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async calculateOrderTotal(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const sessionId = req.headers['x-session-id'] as string | undefined;
      const { shippingAddress, billingAddress, discountCode } = req.body;

      const result = await checkoutService.calculateOrderTotal(
        userId,
        sessionId,
        shippingAddress,
        discountCode
      );

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Calculate order total error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

export default new OrderController();
