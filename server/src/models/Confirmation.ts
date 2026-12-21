import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const confirmationSchema = new Schema(
  {
    confirmationId: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    restaurantId: { type: String, required: true },
    restaurantName: { type: String, required: true },
    itemsSnapshot: { type: [Schema.Types.Mixed], required: true },
    cartHash: { type: String, required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0 },
    tax: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    etaMinutes: { type: Number, required: true, min: 0 },
    requiresHighValueConfirm: { type: Boolean, required: true, default: false },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

confirmationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type ConfirmationDoc = InferSchemaType<typeof confirmationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ConfirmationModel: Model<ConfirmationDoc> =
  (mongoose.models.Confirmation as Model<ConfirmationDoc> | undefined) ??
  mongoose.model<ConfirmationDoc>('Confirmation', confirmationSchema);
