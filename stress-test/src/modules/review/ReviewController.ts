import { Request, Response } from 'express';
import { ReviewService } from './ReviewService';

const reviewService = new ReviewService();

export class ReviewController {
  async createReview(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const result = await reviewService.createReview({
        ...req.body,
        userId,
      });

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(201).json(result.data);
    } catch (error) {
      console.error('Create review error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getReview(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const result = await reviewService.getReview(id);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get review error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getProductReviews(req: Request, res: Response): Promise<void> {
    try {
      const { productId } = req.params;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;

      const result = await reviewService.getProductReviews(productId, limit, offset);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get product reviews error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getUserReviews(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;

      const result = await reviewService.getUserReviews(userId, limit, offset);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get user reviews error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async updateReview(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const userId = (req as any).user?.userId;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const result = await reviewService.updateReview(id, userId, req.body);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Update review error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async deleteReview(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const userId = (req as any).user?.userId;
      const isAdmin = (req as any).user?.role === 'admin';

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const result = await reviewService.deleteReview(id, userId, isAdmin);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json({ message: 'Review deleted successfully' });
    } catch (error) {
      console.error('Delete review error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async moderateReview(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { action, adminResponse } = req.body;

      const result = await reviewService.moderateReview(id, action, adminResponse);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Moderate review error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async markHelpful(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const result = await reviewService.markHelpful(id);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Mark helpful error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getProductRating(req: Request, res: Response): Promise<void> {
    try {
      const { productId } = req.params;
      const result = await reviewService.getProductRating(productId);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get product rating error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getPendingReviews(req: Request, res: Response): Promise<void> {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const offset = parseInt(req.query.offset as string) || 0;

      const result = await reviewService.getPendingReviews(limit, offset);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get pending reviews error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getModerationQueue(req: Request, res: Response): Promise<void> {
    try {
      const result = await reviewService.getModerationQueue();

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get moderation queue error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

export default new ReviewController();
