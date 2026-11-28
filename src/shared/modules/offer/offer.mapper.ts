import {OfferDocument} from './offer.entity.js';
import {OfferDetails, OfferSummary} from './offer-view.type.js';
import {CreateOfferDto} from './dto/create-offer.dto.js';
import {UpdateOfferDto} from './dto/update-offer.dto.js';
import {UserView} from '../user/user-view.type.js';

const editableFields = ['title', 'description', 'publicationDate', 'city', 'previewImage',
  'images', 'isPremium', 'type', 'bedrooms', 'maxAdults', 'price', 'goods', 'location'] as const;

export function pickOfferFields(data: CreateOfferDto): Omit<CreateOfferDto, 'authorId'>;
export function pickOfferFields(data: UpdateOfferDto): UpdateOfferDto;
export function pickOfferFields(data: UpdateOfferDto): UpdateOfferDto {
  return Object.fromEntries(editableFields
    .filter((field) => data[field] !== undefined)
    .map((field) => [field, data[field]]));
}

export function toOfferSummary(offer: OfferDocument, isFavorite: boolean): OfferSummary {
  return {
    id: offer.id, title: offer.title, price: offer.price, type: offer.type, isFavorite,
    publicationDate: offer.publicationDate,
    city: {name: offer.city.name, latitude: offer.city.latitude, longitude: offer.city.longitude},
    previewImage: offer.previewImage, isPremium: offer.isPremium,
    rating: offer.rating, commentsCount: offer.commentsCount
  };
}

export function toOfferDetails(offer: OfferDocument, author: UserView, isFavorite: boolean): OfferDetails {
  return {
    ...toOfferSummary(offer, isFavorite), description: offer.description,
    images: [...offer.images], bedrooms: offer.bedrooms, maxAdults: offer.maxAdults,
    goods: [...offer.goods],
    location: {latitude: offer.location.latitude, longitude: offer.location.longitude}, author,
    createdAt: offer.createdAt, updatedAt: offer.updatedAt
  };
}
