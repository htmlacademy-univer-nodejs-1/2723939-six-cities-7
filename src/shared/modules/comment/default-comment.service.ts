import {inject, injectable} from 'inversify';
import {isObjectIdOrHexString, Model} from 'mongoose';
import {Component} from '../../types/component.enum.js';
import {OfferEntity} from '../offer/offer.entity.js';
import {OfferService} from '../offer/offer-service.interface.js';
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
    await this.requireOffer(data.offerId);
    const author = await this.requireAuthor(data.authorId);
    const comment = await this.model.create({
      text: data.text,
      rating: data.rating,
      offerId: data.offerId,
      authorId: data.authorId,
      publicationDate: new Date()
    });
    try {
      await this.offerService.addCommentRating(data.offerId, data.rating);
    } catch (error) {
      await this.model.deleteOne({_id: comment._id}).exec();
      throw error;
    }
    return this.toView(comment, author);
  }

  public async findByOfferId(offerId: string): Promise<CommentView[]> {
    await this.requireOffer(offerId);
    const comments = await this.model.find({offerId})
      .sort({publicationDate: -1, _id: -1})
      .limit(COMMENT_LIMIT)
      .populate<{authorId: UserDocument}>('authorId')
      .exec();
    return comments.map((comment) => this.toView(comment, comment.authorId));
  }

  public async deleteByOfferId(offerId: string): Promise<void> {
    this.requireId(offerId);
    await this.model.deleteMany({offerId}).exec();
    if (await this.offers.exists({_id: offerId})) {
      await this.offerService.recalculateStatistics(offerId);
    }
  }

  private async requireOffer(offerId: string): Promise<void> {
    this.requireId(offerId);
    if (!await this.offers.exists({_id: offerId})) {
      throw new ServiceError('NOT_FOUND', 'Offer not found.');
    }
  }

  private async requireAuthor(authorId: string): Promise<UserDocument> {
    this.requireId(authorId);
    const author = await this.users.findById(authorId).exec();
    if (!author) {
      throw new ServiceError('NOT_FOUND', 'User not found.');
    }
    return author;
  }

  private requireId(id: string): void {
    if (!isObjectIdOrHexString(id)) {
      throw new ServiceError('INVALID_ARGUMENT', 'Invalid document identifier.');
    }
  }

  private toView(comment: Pick<CommentDocument, 'id' | 'text' | 'rating' | 'publicationDate'>,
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
