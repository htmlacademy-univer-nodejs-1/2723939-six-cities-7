import {ChangeFavoriteDto} from './dto/change-favorite.dto.js';
import {CreateUserDto} from './dto/create-user.dto.js';
import {UserView} from './user-view.type.js';

export interface UserService {
  create(data: CreateUserDto): Promise<UserView>;
  findById(id: string): Promise<UserView | null>;
  findByEmail(email: string): Promise<UserView | null>;
  updateAvatar(id: string, avatar: string): Promise<UserView | null>;
  getFavoriteOfferIds(userId: string): Promise<string[]>;
  addFavorite(userId: string, data: ChangeFavoriteDto): Promise<void>;
  removeFavorite(userId: string, data: ChangeFavoriteDto): Promise<void>;
}
