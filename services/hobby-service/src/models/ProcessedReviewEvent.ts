import { Document, Schema, model } from 'mongoose';

export interface IProcessedReviewEvent extends Document {
  eventId: string;
  targetId: string;
  rating: number;
  popularityIncrement: number;
  eventTimestamp: Date;
  createdAt: Date;
}

const ProcessedReviewEventSchema = new Schema<IProcessedReviewEvent>(
  {
    eventId: { type: String, required: true, unique: true },
    targetId: { type: String, required: true, index: true },
    rating: { type: Number, required: true },
    popularityIncrement: { type: Number, required: true },
    eventTimestamp: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

ProcessedReviewEventSchema.index({ targetId: 1, eventTimestamp: 1 });

export const ProcessedReviewEvent = model<IProcessedReviewEvent>(
  'ProcessedReviewEvent',
  ProcessedReviewEventSchema,
);
