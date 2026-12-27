import {HydratedDocument, Schema, Types} from 'mongoose';
import {OFFER_LIMITS} from '../../offer-limits.js';
import {Offer} from '../../../types/offer.type.js';

export type OfferEntity = Omit<Offer, 'authorId' | 'isFavorite'> & {
  authorId: Types.ObjectId;
  ratingSum: number;
  initialRating?: number;
  importKey?: string;
  importHash?: string;
  createdAt: Date;
  updatedAt: Date;
};
export type OfferDocument = HydratedDocument<OfferEntity>;

const COORDINATES_SCHEMA = new Schema({latitude: Number, longitude: Number}, {_id: false});
const CITY_SCHEMA = new Schema({name: String, latitude: Number, longitude: Number}, {_id: false});

export const OFFER_SCHEMA = new Schema<OfferEntity>({
  title: {type: String, required: true},
  description: {type: String, required: true},
  publicationDate: {type: Date, required: true},
  city: {type: CITY_SCHEMA, required: true},
  previewImage: {type: String, required: true},
  images: {type: [String], required: true},
  isPremium: {type: Boolean, required: true},
  rating: {type: Number, default: OFFER_LIMITS.rating.min},
  initialRating: {type: Number, select: false},
  importKey: {type: String, select: false},
  importHash: {type: String, select: false},
  ratingSum: {type: Number, default: 0, select: false},
  type: {type: String, required: true},
  bedrooms: {type: Number, required: true},
  maxAdults: {type: Number, required: true},
  price: {type: Number, required: true},
  goods: {type: [String], required: true},
  authorId: {type: Schema.Types.ObjectId, ref: 'User', required: true},
  commentsCount: {type: Number, default: 0},
  location: {type: COORDINATES_SCHEMA, required: true}
}, {collection: 'offers', timestamps: true});

OFFER_SCHEMA.index({importKey: 1}, {unique: true, sparse: true});
OFFER_SCHEMA.index({publicationDate: -1, _id: -1});
OFFER_SCHEMA.index({'city.name': 1, isPremium: 1, publicationDate: -1, _id: -1});
