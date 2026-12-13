import {NextFunction, Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {Middleware} from '../http/middleware.interface.js';
import {HttpError} from '../http/http-error.js';
import {RequestAuth} from './request-auth.js';
import {SessionService} from './session.service.js';

export class AuthMiddleware implements Middleware {
  private readonly auth: RequestAuth;

  constructor(sessions: SessionService, private readonly required = true) {
    this.auth = new RequestAuth(sessions);
  }

  public async execute(request: Request, response: Response, next: NextFunction): Promise<void> {
    const user = await this.auth.optional(request);
    if (!user && this.required) {
      next(new HttpError(StatusCodes.UNAUTHORIZED, 'Authorization required.'));
      return;
    }
    response.locals.user = user;
    next();
  }
}
