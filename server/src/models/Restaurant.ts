import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const geoPointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: { type: [Number], required: true },
  },
  { _id: false },
);

const restaurantSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true, index: true },
    cuisine: { type: String, required: true, trim: true, index: true },
    description: { type: String, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    location: { type: geoPointSchema, required: true },
    rating: { type: Number, required: true, min: 0, max: 5, index: true },
    openHours: { type: String, required: true },
    isOpen: { type: Boolean, required: true, index: true },
    priceBand: { type: Number, required: true, min: 1, max: 4 },
  },
  { timestamps: true },
);

restaurantSchema.index({ location: '2dsphere' });
restaurantSchema.index({ city: 1, cuisine: 1, isOpen: 1, rating: -1 });
restaurantSchema.index({ name: 'text', cuisine: 'text' });

export type RestaurantDoc = InferSchemaType<typeof restaurantSchema>;

export const RestaurantModel: Model<RestaurantDoc> =
  (mongoose.models.Restaurant as Model<RestaurantDoc> | undefined) ??
  mongoose.model<RestaurantDoc>('Restaurant', restaurantSchema);
