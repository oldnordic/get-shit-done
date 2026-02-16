import { Request, Response } from 'express';
import { InventoryService } from './InventoryService';

const inventoryService = new InventoryService();

export class InventoryController {
  async getInventory(req: Request, res: Response): Promise<void> {
    try {
      const { productId } = req.params;
      const result = await inventoryService.getInventory(productId);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get inventory error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async createInventory(req: Request, res: Response): Promise<void> {
    try {
      const { productId, initialQuantity } = req.body;
      const result = await inventoryService.createInventory(productId, initialQuantity || 0);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(201).json(result.data);
    } catch (error) {
      console.error('Create inventory error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async adjustStock(req: Request, res: Response): Promise<void> {
    try {
      const { productId, quantity, reason, reference } = req.body;
      const result = await inventoryService.adjustStock(productId, quantity, reason, reference);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Adjust stock error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async reserveStock(req: Request, res: Response): Promise<void> {
    try {
      const { productId, orderId, quantity, expiresAt } = req.body;
      const result = await inventoryService.reserveStock(
        productId,
        orderId,
        quantity,
        new Date(expiresAt)
      );

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(201).json(result.data);
    } catch (error) {
      console.error('Reserve stock error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async releaseReservation(req: Request, res: Response): Promise<void> {
    try {
      const { reservationId } = req.params;
      const result = await inventoryService.releaseReservation(reservationId);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json({ message: 'Reservation released successfully' });
    } catch (error) {
      console.error('Release reservation error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async confirmSale(req: Request, res: Response): Promise<void> {
    try {
      const { productId, orderId, quantity } = req.body;
      const result = await inventoryService.confirmSale(productId, orderId, quantity);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Confirm sale error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async processReturn(req: Request, res: Response): Promise<void> {
    try {
      const { productId, orderId, quantity, reason } = req.body;
      const result = await inventoryService.processReturn(productId, orderId, quantity, reason);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Process return error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async checkAvailability(req: Request, res: Response): Promise<void> {
    try {
      const { productId } = req.params;
      const result = await inventoryService.checkAvailability(productId);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Check availability error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getLowStockAlerts(req: Request, res: Response): Promise<void> {
    try {
      const result = await inventoryService.getLowStockAlerts();
      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get low stock alerts error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getAllStockLevels(req: Request, res: Response): Promise<void> {
    try {
      const result = await inventoryService.getAllStockLevels();
      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get all stock levels error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getTransactions(req: Request, res: Response): Promise<void> {
    try {
      const { productId } = req.params;
      const limit = parseInt(req.query.limit as string) || 100;
      const result = await inventoryService.getTransactions(productId, limit);
      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get transactions error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async cleanExpiredReservations(req: Request, res: Response): Promise<void> {
    try {
      const result = await inventoryService.cleanExpiredReservations();
      res.status(200).json({ cleaned: result.data });
    } catch (error) {
      console.error('Clean expired reservations error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

export default new InventoryController();
