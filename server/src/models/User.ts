import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { DIETS } from '../utils/constants.js';

const addressSchema = new Schema(
  {
    line1: { type: String, required: true, trim: true, default: 'City Center' },
    city: { type: String, required: true, trim: true, index: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, required: true, select: false },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ['user', 'eval'], default: 'user', required: true },
    diet: { type: String, enum: DIETS, default: 'veg', required: true },
    allergens: { type: [String], default: [] },
    defaultBudget: { type: Number, default: 500, min: 0, required: true },
    address: { type: addressSchema, required: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
  },
);

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };

export const UserModel: Model<UserDoc> =
  (mongoose.models.User as Model<UserDoc> | undefined) ??
  mongoose.model<UserDoc>('User', userSchema);
