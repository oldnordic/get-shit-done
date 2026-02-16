import { Router } from 'express';
import { NotificationService } from './NotificationService';
import { authenticate } from '../../middleware/auth';

const router = Router();
const notificationService = new NotificationService();

router.get('/notifications', authenticate, (req, res) => {
  try {
    const userId = (req as any).user?.userId;
    const limit = parseInt(req.query.limit as string) || 50;
    const notifications = notificationService.getAllNotifications(userId, limit);
    res.status(200).json(notifications);
  } catch (error) {
    console.error('Get notifications error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/notifications/unread', authenticate, (req, res) => {
  try {
    const userId = (req as any).user?.userId;
    const notifications = notificationService.getUnreadNotifications(userId);
    res.status(200).json(notifications);
  } catch (error) {
    console.error('Get unread notifications error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/notifications/:id/read', authenticate, (req, res) => {
  try {
    const userId = (req as any).user?.userId;
    const { id } = req.params;
    const marked = notificationService.markAsRead(id, userId);
    res.status(200).json({ marked });
  } catch (error) {
    console.error('Mark as read error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/notifications/read-all', authenticate, (req, res) => {
  try {
    const userId = (req as any).user?.userId;
    const marked = notificationService.markAllAsRead(userId);
    res.status(200).json({ marked });
  } catch (error) {
    console.error('Mark all as read error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/notifications/:id', authenticate, (req, res) => {
  try {
    const userId = (req as any).user?.userId;
    const { id } = req.params;
    const deleted = notificationService.deleteNotification(id, userId);
    res.status(200).json({ deleted });
  } catch (error) {
    console.error('Delete notification error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
