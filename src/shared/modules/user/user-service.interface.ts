import {ChangeFavoriteDto} from './dto/change-favorite.dto.js';
import {CreateUserDto} from './dto/create-user.dto.js';
import {UserView} from './user-view.type.js';

import type {ClientSession} from 'mongoose';

export interface UserService {
  create(data: CreateUserDto, session?: ClientSession): Promise<UserView>;
  findById(id: string, session?: ClientSession): Promise<UserView | null>;
  findByEmail(email: string, session?: ClientSession): Promise<UserView | null>;
  updateAvatar(id: string, avatar: string): Promise<{user: UserView; previousAvatar: string} | null>;
  getFavoriteOfferIds(userId: string): Promise<string[]>;
  addFavorite(userId: string, data: ChangeFavoriteDto): Promise<void>;
  removeFavorite(userId: string, data: ChangeFavoriteDto): Promise<void>;
}
