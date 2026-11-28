import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {Model} from 'mongoose';
import {UserEntity} from '../../shared/modules/user/user.entity.js';
import {toUserView, UserView} from '../../shared/modules/user/user-view.type.js';
import {Component} from '../../shared/types/component.enum.js';
import {HttpError} from '../http/http-error.js';
import {SessionEntity} from './session.entity.js';

const SESSION_DURATION = 24 * 60 * 60 * 1000;
const deriveKey = promisify(scrypt);

export type LoginDto = {email: string; password: string};

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function matchesPassword(password: string, stored?: string): Promise<boolean> {
  const [scheme, salt, hash] = stored?.split('$') ?? [];
  const expected = Buffer.from(hash ?? '', 'hex');
  // Missing accounts still perform the same key derivation as existing accounts.
  const actual = await deriveKey(password, salt ?? 'missing-account', 64) as Buffer;
  return scheme === 'scrypt' && expected.length === actual.length && timingSafeEqual(actual, expected);
}

@injectable()
export class SessionService {
  constructor(
    @inject(Component.SessionModel) private readonly sessions: Model<SessionEntity>,
    @inject(Component.UserModel) private readonly users: Model<UserEntity>
  ) {}

  public async login({email, password}: LoginDto): Promise<{token: string; user: UserView}> {
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new HttpError(StatusCodes.BAD_REQUEST, 'Email and password are required.');
    }
    const user = await this.users.findOne({email: email.trim().toLowerCase()}).select('+password').exec();
    if (!await matchesPassword(password, user?.password) || !user) {
      throw new HttpError(StatusCodes.UNAUTHORIZED, 'Invalid email or password.');
    }
    const token = randomBytes(32).toString('base64url');
    await this.sessions.create({
      tokenHash: hashToken(token),
      userId: user._id,
      expiresAt: new Date(Date.now() + SESSION_DURATION)
    });
    return {token, user: toUserView(user)};
  }

  public async findUser(token: string): Promise<UserView | null> {
    const session = await this.sessions.findOne(this.activeSession(token)).exec();
    const user = session && await this.users.findById(session.userId).exec();
    return user ? toUserView(user) : null;
  }

  public async logout(token: string): Promise<void> {
    const result = await this.sessions.deleteOne(this.activeSession(token)).exec();
    if (!result.deletedCount) {
      throw new HttpError(StatusCodes.UNAUTHORIZED, 'Invalid session.');
    }
  }

  private activeSession(token: string): {tokenHash: string; expiresAt: {$gt: Date}} {
    return {tokenHash: hashToken(token), expiresAt: {$gt: new Date()}};
  }
}
