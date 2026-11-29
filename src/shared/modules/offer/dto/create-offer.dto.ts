import {Offer} from '../../../../types/offer.type.js';

export type CreateOfferDto = Omit<Offer, 'rating' | 'commentsCount' | 'isFavorite'>;
