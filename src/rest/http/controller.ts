import {Request, RequestHandler, Response, Router} from 'express';
import asyncHandler from 'express-async-handler';
import {StatusCodes} from 'http-status-codes';
import {injectable, unmanaged} from 'inversify';
import {Middleware} from './middleware.interface.js';

type HttpMethod = 'get' | 'post' | 'patch' | 'put' | 'delete';

export interface Route {
  method: HttpMethod;
  path: string;
  handler: (request: Request, response: Response) => Promise<void>;
  middleware?: (Middleware | RequestHandler)[];
}

export interface HttpController {
  readonly path: string;
  readonly router: Router;
}

@injectable()
export abstract class Controller implements HttpController {
  public readonly router = Router({mergeParams: true});

  constructor(@unmanaged() public readonly path: string) {}

  protected register({method, path, handler, middleware = []}: Route): void {
    const handlers = middleware.map((item) =>
      typeof item === 'function' ? item : asyncHandler(item.execute.bind(item)));
    this.router[method](path, ...handlers, asyncHandler(handler.bind(this)));
  }

  protected static sendOk(response: Response, data: unknown): void {
    response.status(StatusCodes.OK).json(data);
  }

  protected static sendCreated(response: Response, data: unknown): void {
    response.status(StatusCodes.CREATED).json(data);
  }

  protected static sendNoContent(response: Response): void {
    response.status(StatusCodes.NO_CONTENT).end();
  }
}
