import { Schema, model, Document } from 'mongoose';

export type TargetType = 'EVENT' | 'HOBBY';

export interface IReview extends Document {
  userId: string;
  targetId: string;
  targetType: TargetType;
  rating: number; // 1 to 5
  title?: string;
  comment: string;
  createdAt: Date;
  updatedAt: Date;
}

const ReviewSchema = new Schema<IReview>(
  {
    userId: { type: String, required: true },
    targetId: { type: String, required: true },
    targetType: { type: String, enum: ['EVENT', 'HOBBY'], required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, trim: true },
    comment: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

// Compound unique index ensuring one review per user per target entity
ReviewSchema.index({ userId: 1, targetId: 1, targetType: 1 }, { unique: true });
// Fast query and aggregation index
ReviewSchema.index({ targetId: 1, targetType: 1 });

export const Review = model<IReview>('Review', ReviewSchema);
