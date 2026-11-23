import { Schema, model, Document } from 'mongoose';

export interface IOutboxEvent extends Document {
  eventId: string;
  eventType: string;
  payload: Record<string, unknown>;
  publishedAt: Date | null;
  createdAt: Date;
}

const OutboxEventSchema = new Schema<IOutboxEvent>(
  {
    eventId: { type: String, required: true, unique: true },
    eventType: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

OutboxEventSchema.index({ publishedAt: 1, createdAt: 1 });

export const OutboxEvent = model<IOutboxEvent>('OutboxEvent', OutboxEventSchema);
