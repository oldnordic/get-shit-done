import { Router } from 'express';
import reviewController from './ReviewController';
import { authenticate, authorize } from '../../middleware/auth';

const router = Router();

router.post('/reviews', authenticate, reviewController.createReview.bind(reviewController));
router.get('/reviews/:id', reviewController.getReview.bind(reviewController));
router.put('/reviews/:id', authenticate, reviewController.updateReview.bind(reviewController));
router.delete('/reviews/:id', authenticate, reviewController.deleteReview.bind(reviewController));
router.post('/reviews/:id/helpful', reviewController.markHelpful.bind(reviewController));
router.post('/reviews/:id/moderate', authenticate, authorize('admin'), reviewController.moderateReview.bind(reviewController));

router.get('/products/:productId/reviews', reviewController.getProductReviews.bind(reviewController));
router.get('/products/:productId/rating', reviewController.getProductRating.bind(reviewController));
router.get('/users/reviews', authenticate, reviewController.getUserReviews.bind(reviewController));
router.get('/admin/reviews/pending', authenticate, authorize('admin'), reviewController.getPendingReviews.bind(reviewController));
router.get('/admin/reviews/moderation-queue', authenticate, authorize('admin'), reviewController.getModerationQueue.bind(reviewController));

export default router;
