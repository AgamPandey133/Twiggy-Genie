import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { VEG_TYPES } from '../utils/constants.js';

const dishSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    restaurantId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    vegType: { type: String, enum: VEG_TYPES, required: true, index: true },
    jainFriendly: { type: Boolean, required: true, default: false, index: true },
    // Dataset README says 1-5, but actual dishes.json includes spice_level 0 for mild/sweet items.
    spiceLevel: { type: Number, required: true, min: 0, max: 5, index: true },
    allergens: { type: [String], default: [], index: true },
    price: { type: Number, required: true, min: 0, index: true },
    prepMinutes: { type: Number, required: true, min: 0 },
    rating: { type: Number, required: true, min: 0, max: 5 },
  },
  { timestamps: true },
);

dishSchema.index({ restaurantId: 1, vegType: 1, price: 1 });
dishSchema.index({ restaurantId: 1, jainFriendly: 1, spiceLevel: 1 });
dishSchema.index({ name: 'text' });

export type DishDoc = InferSchemaType<typeof dishSchema>;

export const DishModel: Model<DishDoc> =
  (mongoose.models.Dish as Model<DishDoc> | undefined) ??
  mongoose.model<DishDoc>('Dish', dishSchema);
