import {once} from 'node:events';
import {Server} from 'node:http';
import {AddressInfo} from 'node:net';
import {fileURLToPath} from 'node:url';
import express from 'express';
import cors from 'cors';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {Config} from '../shared/libs/config/config.interface.js';
import {getDatabaseUri} from '../shared/libs/database/database-uri.js';
import {DatabaseClient} from '../shared/libs/database/database-client.interface.js';
import {Logger} from '../shared/libs/logger/logger.interface.js';
import {Component} from '../shared/types/component.enum.js';
import {HttpController} from './http/controller.js';
import {createExceptionFilter} from './http/exception-filter.js';
import {HttpError} from './http/http-error.js';
import {getAvatarDirectory} from './users/avatar-storage.js';

@injectable()
export class Application {
  private readonly app = express();
  private server?: Server;

  constructor(
    @inject(Component.Logger) private readonly logger: Logger,
    @inject(Component.Config) private readonly config: Config,
    @inject(Component.DatabaseClient) private readonly database: DatabaseClient,
    @inject(Component.AuthController) private readonly auth: HttpController,
    @inject(Component.UserController) private readonly users: HttpController,
    @inject(Component.OfferController) private readonly offers: HttpController,
    @inject(Component.FavoriteController) private readonly favorites: HttpController,
    @inject(Component.CommentController) private readonly comments: HttpController
  ) {}

  public async init(): Promise<Server> {
    this.registerMiddleware();
    this.registerControllers();
    try {
      await this.database.connect(getDatabaseUri(this.config));
      const server = this.app.listen(this.config.get('PORT'));
      await once(server, 'listening');
      this.server = server;
      const {port} = server.address() as AddressInfo;
      this.logger.info(`Application initialized. Port: ${port}.`);
      return server;
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  public async stop(): Promise<void> {
    try {
      const server = this.server;
      this.server = undefined;
      if (server?.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
          server.closeIdleConnections?.();
        });
      }
    } finally {
      await this.database.disconnect();
    }
  }

  private registerMiddleware(): void {
    this.app.disable('x-powered-by');
    this.app.use(cors());
    this.app.use(express.json());
    this.app.use((_request, response, next) => {
      response.locals.publicUrl = this.config.get('PUBLIC_URL');
      next();
    });
    this.app.use('/static/avatars', express.static(getAvatarDirectory(this.config.get('UPLOAD_DIRECTORY')), {
      setHeaders: (response) => response.setHeader('X-Content-Type-Options', 'nosniff')
    }));
    this.app.use('/static', express.static(fileURLToPath(new URL('../../markup/img', import.meta.url))));
  }

  private registerControllers(): void {
    for (const controller of [this.auth, this.users, this.comments, this.offers, this.favorites]) {
      this.app.use(controller.path, controller.router);
    }
    this.app.use((_request, _response, next) =>
      next(new HttpError(StatusCodes.NOT_FOUND, 'Route not found.')));
    this.app.use(createExceptionFilter(this.logger));
  }
}
