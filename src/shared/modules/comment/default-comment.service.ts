import {inject, injectable} from 'inversify';
import {ClientSession, Model} from 'mongoose';
import {runTransaction} from '../../libs/database/transaction.js';
import {Component} from '../../types/component.enum.js';
import {OfferEntity} from '../offer/offer.entity.js';
import {OfferService} from '../offer/offer-service.interface.js';
import {requireId} from '../validate-id.js';
import {ServiceError} from '../service-error.js';
import {UserDocument, UserEntity} from '../user/user.entity.js';
import {toUserView} from '../user/user-view.type.js';
import {CommentDocument, CommentEntity} from './comment.entity.js';
import {CommentService} from './comment-service.interface.js';
import {CommentView} from './comment-view.type.js';
import {CreateCommentDto} from './dto/create-comment.dto.js';

const COMMENT_LIMIT = 50;

@injectable()
export class DefaultCommentService implements CommentService {
  constructor(
    @inject(Component.CommentModel) private readonly model: Model<CommentEntity>,
    @inject(Component.OfferModel) private readonly offers: Model<OfferEntity>,
    @inject(Component.UserModel) private readonly users: Model<UserEntity>,
    @inject(Component.OfferService) private readonly offerService: OfferService
  ) {}

  public async create(data: CreateCommentDto): Promise<CommentView> {
    const {text, rating, offerId, authorId} = data;
    requireId(offerId);
    return runTransaction(this.model.db, async (session) => {
      const author = await this.requireAuthor(authorId, session);
      const comment = new this.model({text, rating, offerId, authorId});
      await comment.save({session});
      await this.offerService.addCommentRating(offerId, rating, session);
      return DefaultCommentService.toView(comment, author);
    });
  }

  public async findByOfferId(offerId: string): Promise<CommentView[]> {
    await this.requireOffer(offerId);
    const comments = await this.model.find({offerId})
      .sort({publicationDate: -1, _id: -1})
      .limit(COMMENT_LIMIT)
      .populate<{authorId: UserDocument}>('authorId')
      .exec();
    return comments.map((comment) => DefaultCommentService.toView(comment, comment.authorId));
  }

  public async deleteByOfferId(offerId: string): Promise<void> {
    requireId(offerId);
    await this.model.db.transaction(async (session) => {
      await this.model.deleteMany({offerId}, {session}).exec();
      if (await this.offers.exists({_id: offerId}).session(session)) {
        await this.offerService.recalculateStatistics(offerId, session);
      }
    });
  }

  private async requireOffer(offerId: string): Promise<void> {
    requireId(offerId);
    if (!await this.offers.exists({_id: offerId})) {
      throw new ServiceError('NOT_FOUND', 'Offer not found.');
    }
  }

  private async requireAuthor(authorId: string, session: ClientSession): Promise<UserDocument> {
    requireId(authorId);
    const author = await this.users.findById(authorId).session(session).exec();
    if (!author) {
      throw new ServiceError('NOT_FOUND', 'User not found.');
    }
    return author;
  }

  private static toView(comment: Pick<CommentDocument, 'id' | 'text' | 'rating' | 'publicationDate'>,
    author: UserDocument): CommentView {
    return {
      id: comment.id,
      text: comment.text,
      rating: comment.rating,
      publicationDate: comment.publicationDate,
      author: toUserView(author)
    };
  }
}
