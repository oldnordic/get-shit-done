import { Request, Response } from 'express';
import { CartService } from './CartService';

const cartService = new CartService();

export class CartController {
  async getCart(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      const sessionId = req.headers['x-session-id'] as string | undefined;

      const result = await cartService.getCart(userId, sessionId);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get cart error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async addItem(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      const sessionId = req.headers['x-session-id'] as string | undefined;

      const result = await cartService.addItem(userId, sessionId, req.body);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(201).json(result.data);
    } catch (error) {
      console.error('Add item error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async updateItem(req: Request, res: Response): Promise<void> {
    try {
      const { itemId } = req.params;
      const userId = (req as any).user?.userId;
      const sessionId = req.headers['x-session-id'] as string | undefined;

      const result = await cartService.updateItem(userId, sessionId, itemId, req.body);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Update item error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async removeItem(req: Request, res: Response): Promise<void> {
    try {
      const { itemId } = req.params;
      const userId = (req as any).user?.userId;
      const sessionId = req.headers['x-session-id'] as string | undefined;

      const result = await cartService.removeItem(userId, sessionId, itemId);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Remove item error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async clearCart(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      const sessionId = req.headers['x-session-id'] as string | undefined;

      const result = await cartService.clearCart(userId, sessionId);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json({ message: 'Cart cleared successfully' });
    } catch (error) {
      console.error('Clear cart error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getSummary(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      const sessionId = req.headers['x-session-id'] as string | undefined;
      const discountCode = req.query.discount as string | undefined;

      const result = await cartService.getSummary(userId, sessionId, discountCode);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get summary error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async mergeCart(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const result = await cartService.mergeGuestCart(req.body);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Merge cart error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async applyDiscount(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const { discountCode } = req.body;

      if (!discountCode) {
        res.status(400).json({ error: 'Discount code is required' });
        return;
      }

      const result = await cartService.applyDiscount(userId, discountCode);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Apply discount error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async validateDiscount(req: Request, res: Response): Promise<void> {
    try {
      const { code } = req.params;

      const result = await cartService.validateDiscountCode(code);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Validate discount error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getShippingMethods(req: Request, res: Response): Promise<void> {
    try {
      const subtotal = parseFloat(req.query.subtotal as string) || 0;
      const country = req.query.country as string || 'US';

      const result = await cartService.getShippingMethods(subtotal, country);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get shipping methods error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getTaxRate(req: Request, res: Response): Promise<void> {
    try {
      const country = req.query.country as string || 'US';
      const state = req.query.state as string | undefined;

      const result = await cartService.getTaxRate(country, state);

      res.status(200).json({ data: { rate: result.data } });
    } catch (error) {
      console.error('Get tax rate error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

export default new CartController();
