import {UserResponse} from '../../../types/user.type.js';
import type {UserDocument} from './user.entity.js';

export const DEFAULT_AVATAR = 'avatar.svg';

export type UserView = UserResponse & {
  id: string;
  avatar: string;
  createdAt: Date;
  updatedAt: Date;
};

export function toUserView(user: UserDocument): UserView {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatar: user.avatar ?? DEFAULT_AVATAR,
    type: user.type,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}
