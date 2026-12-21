import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const sessionTokenSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    label: { type: String, default: 'default' },
    isEval: { type: Boolean, default: false, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

sessionTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type SessionTokenDoc = InferSchemaType<typeof sessionTokenSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const SessionTokenModel: Model<SessionTokenDoc> =
  (mongoose.models.SessionToken as Model<SessionTokenDoc> | undefined) ??
  mongoose.model<SessionTokenDoc>('SessionToken', sessionTokenSchema);
