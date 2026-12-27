import {OfferDocument} from './offer.entity.js';
import {OfferDetails, OfferSummary} from './offer-view.type.js';
import {UpdateOfferDto} from './dto/update-offer.dto.js';
import {UserView} from '../user/user-view.type.js';
import {OFFER_LIMITS} from '../../offer-limits.js';

const EDITABLE_FIELDS = ['title', 'description', 'publicationDate', 'city', 'previewImage',
  'images', 'isPremium', 'type', 'bedrooms', 'maxAdults', 'price', 'goods', 'location'] as const;

export function pickOfferFields(data: UpdateOfferDto): UpdateOfferDto {
  return Object.fromEntries(EDITABLE_FIELDS.flatMap((field) =>
    data[field] === undefined ? [] : [[field, data[field]]]
  ));
}

export function toOfferSummary(offer: OfferDocument, isFavorite: boolean): OfferSummary {
  return {
    id: offer.id, title: offer.title, price: offer.price, type: offer.type, isFavorite,
    publicationDate: offer.publicationDate,
    city: {name: offer.city.name, latitude: offer.city.latitude, longitude: offer.city.longitude},
    location: {latitude: offer.location.latitude, longitude: offer.location.longitude},
    previewImage: offer.previewImage, isPremium: offer.isPremium,
    rating: Math.max(offer.rating, OFFER_LIMITS.rating.min), commentsCount: offer.commentsCount
  };
}

export function toOfferDetails(offer: OfferDocument, author: UserView, isFavorite: boolean): OfferDetails {
  return {
    ...toOfferSummary(offer, isFavorite), description: offer.description,
    images: [...offer.images], bedrooms: offer.bedrooms, maxAdults: offer.maxAdults,
    goods: [...offer.goods],
    author,
    createdAt: offer.createdAt, updatedAt: offer.updatedAt
  };
}
