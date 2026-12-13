import {plainToInstance} from 'class-transformer';
import {validate} from 'class-validator';
import {NextFunction, Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {HttpError} from './http-error.js';
import {Middleware} from './middleware.interface.js';

export class ValidateMiddleware<T extends object> implements Middleware {
  constructor(private readonly dto: new () => T, private readonly partial = false) {}

  public async execute(request: Request, _response: Response, next: NextFunction): Promise<void> {
    if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
      next(new HttpError(StatusCodes.BAD_REQUEST, 'Invalid request body.'));
      return;
    }
    const data = plainToInstance(this.dto, request.body);
    const errors = await validate(data, {
      skipUndefinedProperties: this.partial,
      whitelist: true,
      forbidNonWhitelisted: true
    });
    if (errors.length || (this.partial && Object.keys(request.body).length === 0)) {
      next(new HttpError(StatusCodes.BAD_REQUEST, 'Invalid request data.'));
      return;
    }
    request.body = data;
    next();
  }
}
