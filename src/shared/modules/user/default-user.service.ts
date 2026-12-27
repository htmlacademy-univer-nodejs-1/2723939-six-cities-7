import {inject, injectable} from 'inversify';
import {ClientSession, isObjectIdOrHexString, Model} from 'mongoose';
import {Component} from '../../types/component.enum.js';
import {OfferEntity} from '../offer/offer.entity.js';
import {requireId} from '../validate-id.js';
import {ServiceError} from '../service-error.js';
import {ChangeFavoriteDto} from './dto/change-favorite.dto.js';
import {CreateUserDto} from './dto/create-user.dto.js';
import {UserEntity} from './user.entity.js';
import {UserService} from './user-service.interface.js';
import {toUserView, UserView} from './user-view.type.js';
import {hashPassword} from './password.js';

@injectable()
export class DefaultUserService implements UserService {
  constructor(
    @inject(Component.UserModel) private readonly model: Model<UserEntity>,
    @inject(Component.OfferModel) private readonly offerModel: Model<OfferEntity>
  ) {}

  public async create(data: CreateUserDto, session?: ClientSession): Promise<UserView> {
    await this.model.init();
    const user = new this.model({
      name: data.name,
      email: data.email,
      avatar: data.avatar,
      password: await hashPassword(data.password),
      type: data.type
    });
    await user.save({session});
    return toUserView(user);
  }

  public async findById(id: string, session?: ClientSession): Promise<UserView | null> {
    if (!isObjectIdOrHexString(id)) {
      return null;
    }
    const user = await this.model.findById(id).session(session ?? null).exec();
    return user ? toUserView(user) : null;
  }

  public async findByEmail(email: string, session?: ClientSession): Promise<UserView | null> {
    const user = await this.model.findOne({email: email.trim().toLowerCase()}).session(session ?? null).exec();
    return user ? toUserView(user) : null;
  }

  public async updateAvatar(id: string, avatar: string): Promise<{user: UserView; previousAvatar: string} | null> {
    if (!isObjectIdOrHexString(id)) {
      return null;
    }
    const previous = await this.model.findByIdAndUpdate(id, {$set: {avatar}}, {new: false}).exec();
    if (!previous) {
      return null;
    }
    const user = toUserView(previous);
    return {user: {...user, avatar}, previousAvatar: user.avatar};
  }

  public async getFavoriteOfferIds(userId: string): Promise<string[]> {
    requireId(userId);
    const user = await this.model.findById(userId).select('+favoriteOfferIds').exec();
    if (!user) {
      throw new ServiceError('NOT_FOUND', 'User not found.');
    }
    return user.favoriteOfferIds.map((id) => id.toString());
  }

  public async addFavorite(userId: string, data: ChangeFavoriteDto): Promise<void> {
    await this.changeFavorite(userId, data, true);
  }

  public async removeFavorite(userId: string, data: ChangeFavoriteDto): Promise<void> {
    await this.changeFavorite(userId, data, false);
  }

  private async changeFavorite(userId: string, data: ChangeFavoriteDto, add: boolean): Promise<void> {
    requireId(userId);
    requireId(data.offerId);
    await this.model.db.transaction(async (session) => {
      const offer = await this.offerModel.updateOne(
        {_id: data.offerId}, {$inc: {__v: 1}}, {session, timestamps: false}
      ).exec();
      if (!offer.matchedCount) {
        throw new ServiceError('NOT_FOUND', 'Offer not found.');
      }
      const operation = add
        ? {$addToSet: {favoriteOfferIds: data.offerId}}
        : {$pull: {favoriteOfferIds: data.offerId}};
      const result = await this.model.updateOne({_id: userId}, operation, {session}).exec();
      if (!result.matchedCount) {
        throw new ServiceError('NOT_FOUND', 'User not found.');
      }
    });
  }
}
