import {Container} from 'inversify';
import {createConnection, Connection, Model} from 'mongoose';
import {Component} from '../../types/component.enum.js';
import {UserEntity, USER_SCHEMA} from '../../modules/user/user.entity.js';
import {UserService} from '../../modules/user/user-service.interface.js';
import {DefaultUserService} from '../../modules/user/default-user.service.js';
import {OfferEntity, OFFER_SCHEMA} from '../../modules/offer/offer.entity.js';
import {OfferService} from '../../modules/offer/offer-service.interface.js';
import {DefaultOfferService} from '../../modules/offer/default-offer.service.js';
import {CommentEntity, COMMENT_SCHEMA} from '../../modules/comment/comment.entity.js';
import {CommentService} from '../../modules/comment/comment-service.interface.js';
import {DefaultCommentService} from '../../modules/comment/default-comment.service.js';
import {DatabaseClient} from './database-client.interface.js';
import {MongoDatabaseClient} from './mongo.database-client.js';

export function registerDatabase(container: Container): void {
  container.bind<Connection>(Component.Connection).toDynamicValue(() => createConnection()).inSingletonScope();
  container.bind<DatabaseClient>(Component.DatabaseClient).to(MongoDatabaseClient).inSingletonScope();
  container.bind<Model<UserEntity>>(Component.UserModel).toDynamicValue((context) =>
    context.container.get<Connection>(Component.Connection).model<UserEntity>('User', USER_SCHEMA)
  ).inSingletonScope();
  container.bind<Model<OfferEntity>>(Component.OfferModel).toDynamicValue((context) =>
    context.container.get<Connection>(Component.Connection).model<OfferEntity>('Offer', OFFER_SCHEMA)
  ).inSingletonScope();
  container.bind<UserService>(Component.UserService).to(DefaultUserService).inSingletonScope();
  container.bind<Model<CommentEntity>>(Component.CommentModel).toDynamicValue((context) =>
    context.container.get<Connection>(Component.Connection).model<CommentEntity>('Comment', COMMENT_SCHEMA)
  ).inSingletonScope();
  container.bind<CommentService>(Component.CommentService).to(DefaultCommentService).inSingletonScope();
  container.bind<OfferService>(Component.OfferService).to(DefaultOfferService).inSingletonScope();
}
