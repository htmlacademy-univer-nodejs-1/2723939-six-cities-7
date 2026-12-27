import {CityName} from '../../../types/offer.type.js';
import {CreateOfferDto} from './dto/create-offer.dto.js';
import {UpdateOfferDto} from './dto/update-offer.dto.js';
import {OfferDetails, OfferSummary} from './offer-view.type.js';

import type {ClientSession} from 'mongoose';

export type OfferWriteOptions = {session?: ClientSession; importKey?: string; importHash?: string};

export interface OfferService {
  create(data: CreateOfferDto, initialRating?: number, options?: OfferWriteOptions): Promise<OfferDetails>;
  findImport(importKey: string, session: ClientSession): Promise<{importHash?: string} | null>;
  findById(id: string, userId?: string): Promise<OfferDetails | null>;
  find(count?: number, userId?: string): Promise<OfferSummary[]>;
  update(id: string, authorId: string, data: UpdateOfferDto): Promise<OfferDetails>;
  delete(id: string, authorId: string): Promise<void>;
  findPremiumByCity(city: CityName, userId?: string): Promise<OfferSummary[]>;
  findFavorites(userId: string): Promise<OfferSummary[]>;
  addCommentRating(offerId: string, rating: number, session: ClientSession): Promise<void>;
  recalculateStatistics(offerId: string, session?: ClientSession): Promise<void>;
}
