import { Notification, NotificationType, NotificationStatus, EmailNotification, SmsNotification, InAppNotification } from './Notification';
import { v4 as uuidv4 } from 'uuid';

export class NotificationService {
  private queue: Map<string, Notification> = new Map();
  private inAppNotifications: Map<string, InAppNotification[]> = new Map();

  async send(notification: Omit<Notification, 'id' | 'status' | 'createdAt' | 'updatedAt'>): Promise<Notification> {
    const newNotification: Notification = {
      id: this.generateId(),
      status: NotificationStatus.PENDING,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...notification,
    };

    this.queue.set(newNotification.id, newNotification);

    await this.processNotification(newNotification);

    return newNotification;
  }

  async sendEmail(userId: string, to: string, subject: string, content: string, html: boolean = false): Promise<EmailNotification> {
    const notification: EmailNotification = {
      id: this.generateId(),
      userId,
      type: NotificationType.EMAIL,
      channel: NotificationType.EMAIL,
      subject,
      content,
      to,
      html,
      status: NotificationStatus.PENDING,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as EmailNotification;

    await this.processNotification(notification);

    return notification;
  }

  async sendSms(userId: string, phoneNumber: string, content: string): Promise<SmsNotification> {
    const notification: SmsNotification = {
      id: this.generateId(),
      userId,
      type: NotificationType.SMS,
      channel: NotificationType.SMS,
      subject: 'SMS',
      content,
      phoneNumber,
      status: NotificationStatus.PENDING,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as SmsNotification;

    await this.processNotification(notification);

    return notification;
  }

  async sendInApp(userId: string, subject: string, content: string, data?: Record<string, any>): Promise<InAppNotification> {
    const notification: InAppNotification = {
      id: this.generateId(),
      userId,
      type: NotificationType.IN_APP,
      channel: NotificationType.IN_APP,
      subject,
      content,
      data,
      read: false,
      status: NotificationStatus.SENT,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as InAppNotification;

    const userNotifications = this.inAppNotifications.get(userId) || [];
    userNotifications.push(notification);
    this.inAppNotifications.set(userId, userNotifications);

    return notification;
  }

  async markAsRead(notificationId: string, userId: string): Promise<boolean> {
    const userNotifications = this.inAppNotifications.get(userId) || [];
    const notification = userNotifications.find(n => n.id === notificationId);

    if (notification) {
      (notification as InAppNotification).read = true;
      (notification as InAppNotification).readAt = new Date();
      return true;
    }

    return false;
  }

  async markAllAsRead(userId: string): Promise<number> {
    const userNotifications = this.inAppNotifications.get(userId) || [];
    let marked = 0;

    for (const notification of userNotifications) {
      if (!(notification as InAppNotification).read) {
        (notification as InAppNotification).read = true;
        (notification as InAppNotification).readAt = new Date();
        marked++;
      }
    }

    return marked;
  }

  getUnreadNotifications(userId: string): InAppNotification[] {
    const userNotifications = this.inAppNotifications.get(userId) || [];
    return userNotifications.filter(n => !(n as InAppNotification).read);
  }

  getAllNotifications(userId: string, limit: number = 50): InAppNotification[] {
    const userNotifications = this.inAppNotifications.get(userId) || [];
    return userNotifications.slice(-limit).reverse();
  }

  async deleteNotification(notificationId: string, userId: string): Promise<boolean> {
    const userNotifications = this.inAppNotifications.get(userId) || [];
    const index = userNotifications.findIndex(n => n.id === notificationId);

    if (index >= 0) {
      userNotifications.splice(index, 1);
      this.inAppNotifications.set(userId, userNotifications);
      return true;
    }

    return false;
  }

  async sendOrderConfirmation(orderData: any): Promise<void> {
    await this.sendEmail(orderData.userId, orderData.email, 'Order Confirmation', `Your order ${orderData.orderNumber} has been confirmed.`);
    await this.sendInApp(orderData.userId, 'Order Confirmed', `Your order ${orderData.orderNumber} has been confirmed.`);
  }

  async sendShippingNotification(orderData: any): Promise<void> {
    await this.sendEmail(orderData.userId, orderData.email, 'Order Shipped', `Your order ${orderData.orderNumber} has been shipped.`);
    await this.sendInApp(orderData.userId, 'Order Shipped', `Your order ${orderData.orderNumber} has been shipped.`);
  }

  async sendDeliveryNotification(orderData: any): Promise<void> {
    await this.sendEmail(orderData.userId, orderData.email, 'Order Delivered', `Your order ${orderData.orderNumber} has been delivered.`);
    await this.sendInApp(orderData.userId, 'Order Delivered', `Your order ${orderData.orderNumber} has been delivered.`);
  }

  private async processNotification(notification: Notification): Promise<void> {
    try {
      switch (notification.type) {
        case NotificationType.EMAIL:
          await this.sendEmailNotification(notification as EmailNotification);
          break;
        case NotificationType.SMS:
          await this.sendSmsNotification(notification as SmsNotification);
          break;
        case NotificationType.IN_APP:
          break;
        case NotificationType.PUSH:
          await this.sendPushNotification(notification);
          break;
      }

      notification.status = NotificationStatus.SENT;
      notification.sentAt = new Date();
    } catch (error) {
      notification.status = NotificationStatus.FAILED;
      notification.failedAt = new Date();
      notification.error = (error as Error).message;
    }

    notification.updatedAt = new Date();
  }

  private async sendEmailNotification(notification: EmailNotification): Promise<void> {
    console.log(`[EMAIL] To: ${notification.to}, Subject: ${notification.subject}`);
    await this.delay(100);
  }

  private async sendSmsNotification(notification: SmsNotification): Promise<void> {
    console.log(`[SMS] To: ${notification.phoneNumber}, Content: ${notification.content}`);
    await this.delay(50);
  }

  private async sendPushNotification(notification: Notification): Promise<void> {
    console.log(`[PUSH] To: ${notification.userId}, Content: ${notification.content}`);
    await this.delay(50);
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private generateId(): string {
    return `not_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }
}
