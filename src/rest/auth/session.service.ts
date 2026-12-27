import {createHash, randomBytes} from 'node:crypto';
import {matchesPassword} from '../../shared/modules/user/password.js';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {Model} from 'mongoose';
import {UserEntity} from '../../shared/modules/user/user.entity.js';
import {toUserView, UserView} from '../../shared/modules/user/user-view.type.js';
import {Component} from '../../shared/types/component.enum.js';
import {HttpError} from '../http/http-error.js';
import {SessionEntity} from './session.entity.js';

const SESSION_DURATION = 24 * 60 * 60 * 1000;
const SESSION_TOKEN_BYTES = 32;

export type LoginDto = {email: string; password: string};

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@injectable()
export class SessionService {
  constructor(
    @inject(Component.SessionModel) private readonly sessions: Model<SessionEntity>,
    @inject(Component.UserModel) private readonly users: Model<UserEntity>
  ) {}

  public async login({email, password}: LoginDto): Promise<{token: string; user: UserView}> {
    const user = await this.users.findOne({email: email.trim().toLowerCase()}).select('+password').exec();
    if (!await matchesPassword(password, user?.password) || !user) {
      throw new HttpError(StatusCodes.UNAUTHORIZED, 'Invalid email or password.');
    }
    const token = randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
    await this.sessions.create({
      tokenHash: hashToken(token),
      userId: user._id,
      expiresAt: new Date(Date.now() + SESSION_DURATION)
    });
    return {token, user: toUserView(user)};
  }

  public async findUser(token: string): Promise<UserView | null> {
    const session = await this.sessions.findOne(SessionService.getActiveSessionFilter(token)).exec();
    const user = session && await this.users.findById(session.userId).exec();
    return user ? toUserView(user) : null;
  }

  public async logout(token: string): Promise<void> {
    const result = await this.sessions.deleteOne(SessionService.getActiveSessionFilter(token)).exec();
    if (!result.deletedCount) {
      throw new HttpError(StatusCodes.UNAUTHORIZED, 'Invalid session.');
    }
  }

  private static getActiveSessionFilter(token: string): {tokenHash: string; expiresAt: {$gt: Date}} {
    return {tokenHash: hashToken(token), expiresAt: {$gt: new Date()}};
  }
}
