import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { VEG_TYPES } from '../utils/constants.js';

const cartItemSchema = new Schema(
  {
    dishId: { type: String, required: true },
    name: { type: String, required: true },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    vegType: { type: String, enum: VEG_TYPES, required: true },
    jainFriendly: { type: Boolean, required: true, default: false },
    allergens: { type: [String], default: [] },
    spiceLevel: { type: Number, required: true, min: 0, max: 5 },
    prepMinutes: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const cartSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    restaurantId: { type: String, default: null },
    restaurantName: { type: String, default: null },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true },
);

export type CartDoc = InferSchemaType<typeof cartSchema> & { _id: mongoose.Types.ObjectId };

export const CartModel: Model<CartDoc> =
  (mongoose.models.Cart as Model<CartDoc> | undefined) ??
  mongoose.model<CartDoc>('Cart', cartSchema);
