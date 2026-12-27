import {Offer} from '../../../types/offer.type.js';
import {UserView} from '../user/user-view.type.js';

export type OfferSummary = Pick<Offer, 'title' | 'price' | 'type' | 'isFavorite' |
  'publicationDate' | 'location' | 'city' | 'previewImage' | 'isPremium' | 'rating' | 'commentsCount'> & {
  id: string;
};

export type OfferDetails = Omit<Offer, 'authorId'> & {
  id: string;
  author: UserView;
  createdAt: Date;
  updatedAt: Date;
};
