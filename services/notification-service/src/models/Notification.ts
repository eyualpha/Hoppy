import { Document, Schema, model } from 'mongoose';

export type NotificationType =
  'EVENT_REMINDER' | 'EVENT_CANCELLED' | 'NEW_RECOMMENDATION' | 'WELCOME';

export interface INotification extends Document {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      required: true,
      enum: ['EVENT_REMINDER', 'EVENT_CANCELLED', 'NEW_RECOMMENDATION', 'WELCOME'],
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    isRead: { type: Boolean, default: false },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, 'metadata.eventId': 1 });
NotificationSchema.index({ userId: 1, type: 1 });

export const Notification = model<INotification>('Notification', NotificationSchema);
