import {NextFunction, Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {HttpError} from './http-error.js';
import {Middleware} from './middleware.interface.js';

export interface FindById {
  findById(id: string): Promise<unknown | null>;
}

export class DocumentExistsMiddleware implements Middleware {
  constructor(
    private readonly service: FindById,
    private readonly parameter: string,
    private readonly name: string
  ) {}

  public async execute(request: Request, _response: Response, next: NextFunction): Promise<void> {
    if (!await this.service.findById(request.params[this.parameter])) {
      next(new HttpError(StatusCodes.NOT_FOUND, `${this.name} not found.`));
      return;
    }
    next();
  }
}
