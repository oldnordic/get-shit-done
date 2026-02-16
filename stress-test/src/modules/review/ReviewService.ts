import { ReviewRepository } from './ReviewRepository';
import { OrderRepository } from '../order/OrderRepository';
import { ProductRepository } from '../product/ProductRepository';
import {
  Review,
  ReviewStatus,
  CreateReviewDto,
  UpdateReviewDto,
  ReviewStats,
  RatingDistribution,
} from './Review';
import { ServiceResult } from '../product/ProductService';

export class ReviewService {
  private reviewRepository = new ReviewRepository();
  private orderRepository = new OrderRepository();
  private productRepository = new ProductRepository();

  async createReview(dto: CreateReviewDto): Promise<ServiceResult<Review>> {
    const product = await this.productRepository.findById(dto.productId);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    const existing = await this.reviewRepository.getUserReviewForProduct(dto.userId, dto.productId);
    if (existing) {
      return { success: false, error: 'You have already reviewed this product' };
    }

    if (dto.orderId) {
      const order = await this.orderRepository.findById(dto.orderId);
      if (!order || order.userId !== dto.userId) {
        return { success: false, error: 'Order not found' };
      }

      const hasProduct = order.items.some(item => item.productId === dto.productId);
      if (!hasProduct) {
        return { success: false, error: 'Product not found in this order' };
      }
    }

    if (dto.rating < 1 || dto.rating > 5) {
      return { success: false, error: 'Rating must be between 1 and 5' };
    }

    const verifiedPurchase = dto.orderId !== undefined;

    const review = await this.reviewRepository.create({
      ...dto,
      status: ReviewStatus.PENDING,
      verifiedPurchase,
      helpful: 0,
      notHelpful: 0,
    });

    return { success: true, data: review };
  }

  async getReview(id: string): Promise<ServiceResult<Review>> {
    const review = await this.reviewRepository.findById(id);
    if (!review) {
      return { success: false, error: 'Review not found' };
    }
    return { success: true, data: review };
  }

  async getProductReviews(productId: string, limit: number = 50, offset: number = 0): Promise<ServiceResult<Review[]>> {
    const reviews = await this.reviewRepository.findByProductId(productId, limit, offset);
    return { success: true, data: reviews };
  }

  async getUserReviews(userId: string, limit: number = 50, offset: number = 0): Promise<ServiceResult<Review[]>> {
    const reviews = await this.reviewRepository.findByUserId(userId, limit, offset);
    return { success: true, data: reviews };
  }

  async updateReview(id: string, userId: string, dto: UpdateReviewDto): Promise<ServiceResult<Review>> {
    const review = await this.reviewRepository.findById(id);
    if (!review) {
      return { success: false, error: 'Review not found' };
    }

    if (review.userId !== userId) {
      return { success: false, error: 'Unauthorized' };
    }

    if (dto.rating !== undefined && (dto.rating < 1 || dto.rating > 5)) {
      return { success: false, error: 'Rating must be between 1 and 5' };
    }

    const updated = await this.reviewRepository.update(id, dto);
    return { success: true, data: updated! };
  }

  async deleteReview(id: string, userId: string, isAdmin: boolean = false): Promise<ServiceResult> {
    const review = await this.reviewRepository.findById(id);
    if (!review) {
      return { success: false, error: 'Review not found' };
    }

    if (review.userId !== userId && !isAdmin) {
      return { success: false, error: 'Unauthorized' };
    }

    const deleted = await this.reviewRepository.delete(id);
    if (!deleted) {
      return { success: false, error: 'Failed to delete review' };
    }

    return { success: true };
  }

  async moderateReview(id: string, action: 'approve' | 'reject', adminResponse?: string): Promise<ServiceResult<Review>> {
    const review = await this.reviewRepository.findById(id);
    if (!review) {
      return { success: false, error: 'Review not found' };
    }

    const status = action === 'approve' ? ReviewStatus.APPROVED : ReviewStatus.REJECTED;

    const updated = await this.reviewRepository.update(id, {
      status,
      adminResponse: adminResponse || review.adminResponse,
    });

    return { success: true, data: updated! };
  }

  async markHelpful(id: string): Promise<ServiceResult<Review>> {
    const review = await this.reviewRepository.findById(id);
    if (!review) {
      return { success: false, error: 'Review not found' };
    }

    await this.reviewRepository.incrementHelpful(id);
    const updated = await this.reviewRepository.findById(id);

    return { success: true, data: updated! };
  }

  async markNotHelpful(id: string): Promise<ServiceResult<Review>> {
    const review = await this.reviewRepository.findById(id);
    if (!review) {
      return { success: false, error: 'Review not found' };
    }

    await this.reviewRepository.incrementNotHelpful(id);
    const updated = await this.reviewRepository.findById(id);

    return { success: true, data: updated! };
  }

  async getProductRating(productId: string): Promise<ServiceResult<ReviewStats>> {
    const product = await this.productRepository.findById(productId);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    const stats = await this.reviewRepository.getProductStats(productId);

    const verifiedSql = 'SELECT COUNT(*) as count FROM reviews WHERE productId = ? AND status = ? AND verifiedPurchase = 1';
    const verifiedResult = this.reviewRepository['db'].get<{ count: number }>(verifiedSql, [productId, ReviewStatus.APPROVED]);

    const reviewStats: ReviewStats = {
      averageRating: Math.round(stats.averageRating * 10) / 10,
      totalReviews: stats.totalReviews,
      ratingDistribution: stats.ratingDistribution as RatingDistribution,
      verifiedPurchaseCount: verifiedResult?.count || 0,
    };

    return { success: true, data: reviewStats };
  }

  async getPendingReviews(limit: number = 100, offset: number = 0): Promise<ServiceResult<Review[]>> {
    const reviews = await this.reviewRepository.findByStatus(ReviewStatus.PENDING, limit, offset);
    return { success: true, data: reviews };
  }

  async getModerationQueue(): Promise<ServiceResult<{
    pending: number;
    total: Review[];
  }>> {
    const pendingCount = await this.reviewRepository.countByStatus(ReviewStatus.PENDING);
    const pendingReviews = await this.reviewRepository.findByStatus(ReviewStatus.PENDING, 50, 0);

    return {
      success: true,
      data: {
        pending: pendingCount,
        total: pendingReviews,
      },
    };
  }

  async autoModerateReview(review: Review): Promise<{ approved: boolean; reason?: string }> {
    const blockedWords = ['spam', 'fake', 'scam', 'bot'];
    const comment = review.comment.toLowerCase();

    for (const word of blockedWords) {
      if (comment.includes(word)) {
        return { approved: false, reason: `Contains blocked word: ${word}` };
      }
    }

    if (review.comment.length < 10) {
      return { approved: false, reason: 'Comment too short' };
    }

    if (review.comment.length > 2000) {
      return { approved: false, reason: 'Comment too long' };
    }

    if (review.verifiedPurchase) {
      return { approved: true };
    }

    return { approved: true, reason: 'Passed moderation checks' };
  }
}
