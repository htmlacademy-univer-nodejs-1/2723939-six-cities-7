import {NextFunction, Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {isObjectIdOrHexString} from 'mongoose';
import {HttpError} from './http-error.js';
import {Middleware} from './middleware.interface.js';

export class ObjectIdMiddleware implements Middleware {
  constructor(private readonly parameter: string) {}

  public execute(request: Request, _response: Response, next: NextFunction): void {
    if (!isObjectIdOrHexString(request.params[this.parameter])) {
      next(new HttpError(StatusCodes.BAD_REQUEST, 'Invalid document identifier.'));
      return;
    }
    next();
  }
}
