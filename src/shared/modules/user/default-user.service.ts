import {randomBytes, scryptSync} from 'node:crypto';
import {inject, injectable} from 'inversify';
import {isObjectIdOrHexString, Model} from 'mongoose';
import {Component} from '../../types/component.enum.js';
import {OfferEntity} from '../offer/offer.entity.js';
import {ServiceError} from '../service-error.js';
import {ChangeFavoriteDto} from './dto/change-favorite.dto.js';
import {CreateUserDto} from './dto/create-user.dto.js';
import {UserEntity} from './user.entity.js';
import {UserService} from './user-service.interface.js';
import {toUserView, UserView} from './user-view.type.js';

@injectable()
export class DefaultUserService implements UserService {
  constructor(
    @inject(Component.UserModel) private readonly model: Model<UserEntity>,
    @inject(Component.OfferModel) private readonly offerModel: Model<OfferEntity>
  ) {}

  public async create(data: CreateUserDto): Promise<UserView> {
    await this.model.init();
    const user = await this.model.create({
      name: data.name,
      email: data.email,
      avatar: data.avatar,
      password: this.hashPassword(data.password),
      type: data.type
    });
    return toUserView(user);
  }

  private hashPassword(password: string): string {
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    return `scrypt$${salt}$${hash}`;
  }

  public async findById(id: string): Promise<UserView | null> {
    if (!isObjectIdOrHexString(id)) {
      return null;
    }
    const user = await this.model.findById(id).exec();
    return user ? toUserView(user) : null;
  }

  public async findByEmail(email: string): Promise<UserView | null> {
    const user = await this.model.findOne({email: email.trim().toLowerCase()}).exec();
    return user ? toUserView(user) : null;
  }

  public async updateAvatar(id: string, avatar: string): Promise<UserView | null> {
    if (!isObjectIdOrHexString(id)) {
      return null;
    }
    const user = await this.model.findByIdAndUpdate(id, {$set: {avatar}}, {new: true}).exec();
    return user ? toUserView(user) : null;
  }

  public async getFavoriteOfferIds(userId: string): Promise<string[]> {
    this.checkId(userId);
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
    this.checkId(userId);
    this.checkId(data.offerId);
    if (!await this.offerModel.exists({_id: data.offerId})) {
      throw new ServiceError('NOT_FOUND', 'Offer not found.');
    }
    const operation = add
      ? {$addToSet: {favoriteOfferIds: data.offerId}}
      : {$pull: {favoriteOfferIds: data.offerId}};
    const result = await this.model.updateOne({_id: userId}, operation).exec();
    if (!result.matchedCount) {
      throw new ServiceError('NOT_FOUND', 'User not found.');
    }
  }

  private checkId(id: string): void {
    if (!isObjectIdOrHexString(id)) {
      throw new ServiceError('INVALID_ARGUMENT', 'Invalid identifier.');
    }
  }
}
