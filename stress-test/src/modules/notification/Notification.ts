export enum NotificationType {
  EMAIL = 'email',
  SMS = 'sms',
  IN_APP = 'in_app',
  PUSH = 'push',
}

export enum NotificationStatus {
  PENDING = 'pending',
  SENT = 'sent',
  FAILED = 'failed',
}

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  channel: NotificationType;
  subject: string;
  content: string;
  data?: Record<string, any>;
  status: NotificationStatus;
  scheduledFor?: Date;
  sentAt?: Date;
  failedAt?: Date;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationTemplate {
  id: string;
  name: string;
  type: NotificationType;
  subject: string;
  body: string;
  variables: string[];
}

export interface EmailNotification extends Notification {
  type: NotificationType.EMAIL;
  to: string;
  from?: string;
  html?: boolean;
}

export interface SmsNotification extends Notification {
  type: NotificationType.SMS;
  phoneNumber: string;
}

export interface PushNotification extends Notification {
  type: NotificationType.PUSH;
  deviceToken: string;
  title?: string;
}

export interface InAppNotification extends Notification {
  type: NotificationType.IN_APP;
  read: boolean;
  readAt?: Date;
}
