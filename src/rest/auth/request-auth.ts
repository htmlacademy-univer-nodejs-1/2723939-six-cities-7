import {Request} from 'express';
import {StatusCodes} from 'http-status-codes';
import {UserView} from '../../shared/modules/user/user-view.type.js';
import {HttpError} from '../http/http-error.js';
import {SessionService} from './session.service.js';

export class RequestAuth {
  constructor(private readonly sessions: SessionService) {}

  public async optional(request: Request): Promise<UserView | undefined> {
    if (request.headers.authorization === undefined) {
      return undefined;
    }
    return this.required(request);
  }

  public async required(request: Request): Promise<UserView> {
    const user = await this.sessions.findUser(RequestAuth.getToken(request));
    if (!user) {
      throw new HttpError(StatusCodes.UNAUTHORIZED, 'Invalid session.');
    }
    return user;
  }

  public static getToken(request: Request): string {
    const token = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) {
      throw new HttpError(StatusCodes.UNAUTHORIZED, 'A Bearer token is required.');
    }
    return token;
  }
}
