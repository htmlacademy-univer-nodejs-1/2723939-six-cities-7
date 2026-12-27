import 'reflect-metadata';
import {Container} from 'inversify';
import {Config} from '../shared/libs/config/config.interface.js';
import {RestConfigService} from '../shared/libs/config/rest.config.js';
import {Component} from '../shared/types/component.enum.js';
import {Application} from './application.js';
import {createContainer} from '../shared/container.js';
import {Connection, Model} from 'mongoose';
import {AuthController} from './auth/auth.controller.js';
import {SessionEntity, SESSION_SCHEMA} from './auth/session.entity.js';
import {SessionService} from './auth/session.service.js';
import {FavoriteController} from './offers/favorite.controller.js';
import {OfferController} from './offers/offer.controller.js';
import {UserController} from './users/user.controller.js';
import {CommentController} from './comments/comment.controller.js';

export function createRestContainer(prettyLogs = false): Container {
  const container = createContainer(prettyLogs);
  container.bind<Config>(Component.Config).to(RestConfigService).inSingletonScope();
  container.bind<Model<SessionEntity>>(Component.SessionModel).toDynamicValue(({container: scope}) =>
    scope.get<Connection>(Component.Connection).model<SessionEntity>('Session', SESSION_SCHEMA)
  ).inSingletonScope();
  container.bind(Component.SessionService).to(SessionService).inSingletonScope();
  container.bind(Component.AuthController).to(AuthController).inSingletonScope();
  container.bind(Component.UserController).to(UserController).inSingletonScope();
  container.bind(Component.CommentController).to(CommentController).inSingletonScope();
  container.bind(Component.OfferController).to(OfferController).inSingletonScope();
  container.bind(Component.FavoriteController).to(FavoriteController).inSingletonScope();
  container.bind<Application>(Component.Application).to(Application).inSingletonScope();
  return container;
}
