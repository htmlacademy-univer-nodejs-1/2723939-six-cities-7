import {inject, injectable} from 'inversify';
import {ClientSession, FilterQuery, isObjectIdOrHexString, Model, Types} from 'mongoose';
import {CityName} from '../../../types/offer.type.js';
import {Component} from '../../types/component.enum.js';
import {CommentEntity} from '../comment/comment.entity.js';
import {requireId} from '../validate-id.js';
import {ServiceError} from '../service-error.js';
import {UserEntity} from '../user/user.entity.js';
import {UserService} from '../user/user-service.interface.js';
import {CreateOfferDto} from './dto/create-offer.dto.js';
import {UpdateOfferDto} from './dto/update-offer.dto.js';
import {OfferDocument, OfferEntity} from './offer.entity.js';
import {OfferService, OfferWriteOptions} from './offer-service.interface.js';
import {OfferDetails, OfferSummary} from './offer-view.type.js';
import {pickOfferFields, toOfferDetails, toOfferSummary} from './offer.mapper.js';
import {addRatingPipeline} from './offer-statistics.js';
import {OFFER_LIMITS} from '../../offer-limits.js';

const SUMMARY_FIELDS = 'title price type publicationDate city location previewImage isPremium rating commentsCount';
const DEFAULT_OFFER_COUNT = 60;
const PREMIUM_OFFER_COUNT = 3;

@injectable()
export class DefaultOfferService implements OfferService {
  constructor(
    @inject(Component.OfferModel) private readonly model: Model<OfferEntity>,
    @inject(Component.CommentModel) private readonly comments: Model<CommentEntity>,
    @inject(Component.UserModel) private readonly users: Model<UserEntity>,
    @inject(Component.UserService) private readonly userService: UserService
  ) {}

  public async create(data: CreateOfferDto, initialRating = OFFER_LIMITS.rating.min,
    options: OfferWriteOptions = {}): Promise<OfferDetails> {
    requireId(data.authorId);
    const {min, max, scale} = OFFER_LIMITS.rating;
    if (initialRating < min || initialRating > max || !Number.isInteger(initialRating * scale)) {
      throw new ServiceError('INVALID_ARGUMENT', 'Invalid initial rating.');
    }
    const author = await this.userService.findById(data.authorId, options.session);
    if (!author) {
      throw new ServiceError('NOT_FOUND', 'Offer author not found.');
    }
    const offer = new this.model({
      ...pickOfferFields(data), authorId: data.authorId, rating: initialRating, initialRating,
      importKey: options.importKey, importHash: options.importHash
    });
    await offer.save({session: options.session});
    return toOfferDetails(offer, author, false);
  }

  public async findImport(importKey: string, session: ClientSession): Promise<{importHash?: string} | null> {
    return this.model.findOne({importKey}).select('importHash').session(session).lean().exec();
  }

  public async findById(id: string, userId?: string): Promise<OfferDetails | null> {
    if (!isObjectIdOrHexString(id)) {
      return null;
    }
    const offer = await this.model.findById(id).exec();
    return offer ? this.getDetails(offer, userId) : null;
  }

  public async find(count = DEFAULT_OFFER_COUNT, userId?: string): Promise<OfferSummary[]> {
    if (!Number.isSafeInteger(count) || count < 1) {
      throw new ServiceError('INVALID_ARGUMENT', 'Offer count must be a positive integer.');
    }
    return this.getSummaries({}, count, await this.getFavoriteIds(userId));
  }

  public async findPremiumByCity(city: CityName, userId?: string): Promise<OfferSummary[]> {
    return this.getSummaries({'city.name': city, isPremium: true},
      PREMIUM_OFFER_COUNT, await this.getFavoriteIds(userId));
  }

  public async findFavorites(userId: string): Promise<OfferSummary[]> {
    const favorites = await this.userService.getFavoriteOfferIds(userId);
    return this.getSummaries({_id: {$in: favorites}}, undefined, favorites);
  }

  public async update(id: string, authorId: string, data: UpdateOfferDto): Promise<OfferDetails> {
    await this.requireOwner(id, authorId);
    const offer = await this.model.findOneAndUpdate({_id: id, authorId},
      {$set: pickOfferFields(data)}, {new: true}).exec();
    if (!offer) {
      throw new ServiceError('NOT_FOUND', 'Offer not found.');
    }
    return this.getDetails(offer, authorId);
  }

  public async delete(id: string, authorId: string): Promise<void> {
    await this.model.db.transaction(async (session) => {
      await this.requireOwner(id, authorId, session);
      const result = await this.model.deleteOne({_id: id, authorId}, {session}).exec();
      if (!result.deletedCount) {
        throw new ServiceError('NOT_FOUND', 'Offer not found.');
      }
      await this.comments.deleteMany({offerId: id}, {session}).exec();
      const offerId = new Types.ObjectId(id);
      await this.users.updateMany({favoriteOfferIds: offerId}, {$pull: {favoriteOfferIds: offerId}}, {session}).exec();
    });
  }

  public async addCommentRating(offerId: string, rating: number, session: ClientSession): Promise<void> {
    requireId(offerId);
    const result = await this.model.updateOne({_id: offerId}, addRatingPipeline(rating), {session}).exec();
    if (!result.matchedCount) {
      throw new ServiceError('NOT_FOUND', 'Offer not found.');
    }
  }

  public async recalculateStatistics(offerId: string, session?: ClientSession): Promise<void> {
    requireId(offerId);
    if (!session) {
      return this.model.db.transaction((transaction) => this.recalculateStatistics(offerId, transaction));
    }
    const offer = await this.model.findById(offerId).select('+initialRating rating commentsCount').session(session).exec();
    if (!offer) {
      throw new ServiceError('NOT_FOUND', 'Offer not found.');
    }
    const [totals] = await this.comments.aggregate<{ratingSum: number; commentsCount: number}>([
      {$match: {offerId: new Types.ObjectId(offerId)}},
      {$group: {_id: null, ratingSum: {$sum: '$rating'}, commentsCount: {$sum: 1}}}
    ]).session(session).exec();
    const {ratingSum, commentsCount} = totals ?? {ratingSum: 0, commentsCount: 0};
    const {min, scale} = OFFER_LIMITS.rating;
    const initialRating = offer.initialRating ?? (offer.commentsCount ? min : Math.max(min, offer.rating));
    const rating = commentsCount ? Math.round(ratingSum / commentsCount * scale) / scale : initialRating;
    const result = await this.model.updateOne({_id: offerId},
      {$set: {ratingSum, commentsCount, rating, initialRating}}, {session}).exec();
    if (!result.matchedCount) {
      throw new ServiceError('NOT_FOUND', 'Offer not found.');
    }
  }

  private async getSummaries(filter: FilterQuery<OfferEntity>, count: number | undefined,
    favoriteIds: string[]): Promise<OfferSummary[]> {
    const query = this.model.find(filter).select(SUMMARY_FIELDS)
      .sort({publicationDate: -1, _id: -1});
    if (count !== undefined) {
      query.limit(count);
    }
    const offers = await query.exec();
    const favorites = new Set(favoriteIds);
    return offers.map((offer) => toOfferSummary(offer, favorites.has(offer.id)));
  }

  private async getDetails(offer: OfferDocument, userId?: string): Promise<OfferDetails> {
    const [author, favorites] = await Promise.all([
      this.userService.findById(offer.authorId.toString()),
      this.getFavoriteIds(userId)
    ]);
    if (!author) {
      throw new ServiceError('NOT_FOUND', 'Offer author not found.');
    }
    return toOfferDetails(offer, author, favorites.includes(offer.id));
  }

  private async getFavoriteIds(userId?: string): Promise<string[]> {
    return userId === undefined ? [] : this.userService.getFavoriteOfferIds(userId);
  }

  private async requireOwner(id: string, authorId: string, session?: ClientSession): Promise<void> {
    requireId(id);
    requireId(authorId);
    const offer = await this.model.findById(id).select('authorId').session(session ?? null).exec();
    if (!offer) {
      throw new ServiceError('NOT_FOUND', 'Offer not found.');
    }
    if (!offer.authorId.equals(authorId)) {
      throw new ServiceError('FORBIDDEN', 'Only the author can change this offer.');
    }
  }
}
