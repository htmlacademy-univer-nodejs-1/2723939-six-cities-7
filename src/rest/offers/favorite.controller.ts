import {Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {OfferService} from '../../shared/modules/offer/offer-service.interface.js';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {Component} from '../../shared/types/component.enum.js';
import {requestUser} from '../http/request-user.js';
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
    @inject(Component.UserService) private readonly users: UserService
  ) {
    super('/favorites');
    this.register({method: 'get', path: '/', handler: this.index});
    const objectId = new ObjectIdMiddleware('offerId');
    const exists = new DocumentExistsMiddleware(this.offers, 'offerId', 'Offer');
    this.register({method: 'put', path: '/:offerId', handler: this.add, middleware: [objectId, exists]});
    this.register({method: 'delete', path: '/:offerId', handler: this.delete, middleware: [objectId, exists]});
  }

  private async index(request: Request, response: Response): Promise<void> {
    const userId = await requestUser(request, this.users);
    const favorites = await this.offers.findFavorites(userId);
    this.ok(response, favorites.map((offer) => offerResponse(request, offer)));
  }

  private async add(request: Request, response: Response): Promise<void> {
    const userId = await requestUser(request, this.users);
    const id = offerId(request.params.offerId);
    await this.users.addFavorite(userId, {offerId: id});
    const offer = await this.offers.findById(id, userId);
    if (!offer) {
      throw new HttpError(StatusCodes.NOT_FOUND, 'Offer not found.');
    }
    this.ok(response, offerResponse(request, offer));
  }

  private async delete(request: Request, response: Response): Promise<void> {
    const userId = await requestUser(request, this.users);
    await this.users.removeFavorite(userId, {offerId: offerId(request.params.offerId)});
    this.noContent(response);
  }
}
