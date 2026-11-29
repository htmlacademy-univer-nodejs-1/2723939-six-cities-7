import {CityName} from '../../../types/offer.type.js';
import {CreateOfferDto} from './dto/create-offer.dto.js';
import {UpdateOfferDto} from './dto/update-offer.dto.js';
import {OfferDetails, OfferSummary} from './offer-view.type.js';

export interface OfferService {
  create(data: CreateOfferDto): Promise<OfferDetails>;
  findById(id: string, userId?: string): Promise<OfferDetails | null>;
  find(count?: number, userId?: string): Promise<OfferSummary[]>;
  update(id: string, authorId: string, data: UpdateOfferDto): Promise<OfferDetails>;
  delete(id: string, authorId: string): Promise<void>;
  findPremiumByCity(city: CityName, userId?: string): Promise<OfferSummary[]>;
  findFavorites(userId: string): Promise<OfferSummary[]>;
  addCommentRating(offerId: string, rating: number): Promise<void>;
  recalculateStatistics(offerId: string): Promise<void>;
}
