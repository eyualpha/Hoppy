import { model, Schema, Types } from 'mongoose';

export const DIFFICULTY_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type DifficultyLevel = (typeof DIFFICULTY_LEVELS)[number];

export interface IHobby {
  name: string;
  slug: string;
  description: string;
  category: Types.ObjectId;
  tags: string[];
  difficulty: DifficultyLevel;
  imageUrl?: string;
  popularity: number;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const hobbySchema = new Schema<IHobby>(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
      default: [],
    },
    difficulty: {
      type: String,
      enum: DIFFICULTY_LEVELS,
      default: 'beginner',
      required: true,
    },
    imageUrl: { type: String, trim: true, maxlength: 2048 },
    popularity: { type: Number, min: 0, default: 0 },
    isDeleted: { type: Boolean, default: false, required: true },
  },
  { timestamps: true },
);

hobbySchema.index(
  { name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);
hobbySchema.index({ slug: 1 }, { unique: true });
hobbySchema.index({ name: 'text', description: 'text', tags: 'text' });
hobbySchema.index({ category: 1, popularity: -1 });
hobbySchema.index({ tags: 1 });

export const Hobby = model<IHobby>('Hobby', hobbySchema);
