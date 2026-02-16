import { Request, Response } from 'express';
import { AnalyticsService } from './AnalyticsService';
import { UserService } from '../user/UserService';
import { ProductService, CategoryService } from '../product/ProductService';

const analyticsService = new AnalyticsService();
const userService = new UserService();
const productService = new ProductService();
const categoryService = new CategoryService();

export class AdminController {
  async getDashboard(req: Request, res: Response): Promise<void> {
    try {
      const data = await analyticsService.getDashboardData();
      res.status(200).json(data);
    } catch (error) {
      console.error('Get dashboard error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getSalesMetrics(req: Request, res: Response): Promise<void> {
    try {
      const days = parseInt(req.query.days as string) || 30;
      const metrics = await analyticsService.getSalesMetrics(days);
      res.status(200).json(metrics);
    } catch (error) {
      console.error('Get sales metrics error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getUserMetrics(req: Request, res: Response): Promise<void> {
    try {
      const days = parseInt(req.query.days as string) || 30;
      const metrics = await analyticsService.getUserMetrics(days);
      res.status(200).json(metrics);
    } catch (error) {
      console.error('Get user metrics error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getProductMetrics(req: Request, res: Response): Promise<void> {
    try {
      const metrics = await analyticsService.getProductMetrics();
      res.status(200).json(metrics);
    } catch (error) {
      console.error('Get product metrics error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getAllUsers(req: Request, res: Response): Promise<void> {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const offset = parseInt(req.query.offset as string) || 0;
      const result = await userService.getAllUsers(limit, offset);
      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get all users error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async updateUserRole(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const { role } = req.body;
      const result = await userService.updateUserRole(userId, role);
      res.status(200).json(result.data);
    } catch (error) {
      console.error('Update user role error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async deactivateUser(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const result = await userService.deactivateUser(userId);
      res.status(200).json(result);
    } catch (error) {
      console.error('Deactivate user error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getSystemHealth(req: Request, res: Response): Promise<void> {
    try {
      const health = {
        status: 'healthy',
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        timestamp: new Date(),
      };
      res.status(200).json(health);
    } catch (error) {
      console.error('Get system health error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

export default new AdminController();
