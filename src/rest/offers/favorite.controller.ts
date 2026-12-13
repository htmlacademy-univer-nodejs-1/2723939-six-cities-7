import {Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {OfferService} from '../../shared/modules/offer/offer-service.interface.js';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {Component} from '../../shared/types/component.enum.js';
import {AuthMiddleware} from '../auth/auth.middleware.js';
import {SessionService} from '../auth/session.service.js';
import {Controller} from '../http/controller.js';
import {HttpError} from '../http/http-error.js';
import {ObjectIdMiddleware} from '../http/object-id.middleware.js';
import {DocumentExistsMiddleware} from '../http/document-exists.middleware.js';
import {offerResponse} from '../http/response-objects.js';
import {offerId} from './offer-id.js';

@injectable()
export class FavoriteController extends Controller {
  constructor(
    @inject(Component.OfferService) private readonly offers: OfferService,
    @inject(Component.UserService) private readonly users: UserService,
    @inject(Component.SessionService) sessions: SessionService
  ) {
    super('/favorites');
    const authorized = new AuthMiddleware(sessions);
    this.register({method: 'get', path: '/', handler: this.index, middleware: [authorized]});
    const objectId = new ObjectIdMiddleware('offerId');
    const exists = new DocumentExistsMiddleware(this.offers, 'offerId', 'Offer');
    this.register({method: 'put', path: '/:offerId', handler: this.add, middleware: [objectId, authorized, exists]});
    this.register({method: 'delete', path: '/:offerId', handler: this.delete, middleware: [objectId, authorized, exists]});
  }

  private async index(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user.id;
    const favorites = await this.offers.findFavorites(userId);
    this.ok(response, favorites.map((offer) => offerResponse(request, offer)));
  }

  private async add(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user.id;
    const id = offerId(request.params.offerId);
    await this.users.addFavorite(userId, {offerId: id});
    const offer = await this.offers.findById(id, userId);
    if (!offer) {
      throw new HttpError(StatusCodes.NOT_FOUND, 'Offer not found.');
    }
    this.ok(response, offerResponse(request, offer));
  }

  private async delete(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user.id;
    await this.users.removeFavorite(userId, {offerId: offerId(request.params.offerId)});
    this.noContent(response);
  }
}
