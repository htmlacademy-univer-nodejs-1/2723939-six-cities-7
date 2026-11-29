import {Request, RequestHandler, Response, Router} from 'express';
import asyncHandler from 'express-async-handler';
import {StatusCodes} from 'http-status-codes';
import {injectable, unmanaged} from 'inversify';

type HttpMethod = 'get' | 'post' | 'patch' | 'put' | 'delete';

export interface Route {
  method: HttpMethod;
  path: string;
  handler: (request: Request, response: Response) => Promise<void>;
  middleware?: RequestHandler[];
}

export interface HttpController {
  readonly path: string;
  readonly router: Router;
}

@injectable()
export abstract class Controller implements HttpController {
  public readonly router = Router();

  constructor(@unmanaged() public readonly path: string) {}

  protected register({method, path, handler, middleware = []}: Route): void {
    this.router[method](path, ...middleware, asyncHandler(handler.bind(this)));
  }

  protected ok(response: Response, data: unknown): void {
    response.status(StatusCodes.OK).json(data);
  }

  protected created(response: Response, data: unknown): void {
    response.status(StatusCodes.CREATED).json(data);
  }

  protected noContent(response: Response): void {
    response.status(StatusCodes.NO_CONTENT).end();
  }
}
