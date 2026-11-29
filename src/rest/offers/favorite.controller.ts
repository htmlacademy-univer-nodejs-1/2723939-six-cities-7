import {Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {OfferService} from '../../shared/modules/offer/offer-service.interface.js';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {Component} from '../../shared/types/component.enum.js';
import {RequestAuth} from '../auth/request-auth.js';
import {SessionService} from '../auth/session.service.js';
import {Controller} from '../http/controller.js';
import {HttpError} from '../http/http-error.js';
import {offerResponse} from '../http/response-objects.js';
import {offerId} from './offer-id.js';

@injectable()
export class FavoriteController extends Controller {
  private readonly auth: RequestAuth;

  constructor(
    @inject(Component.OfferService) private readonly offers: OfferService,
    @inject(Component.UserService) private readonly users: UserService,
    @inject(Component.SessionService) sessions: SessionService
  ) {
    super('/favorites');
    this.auth = new RequestAuth(sessions);
    this.register({method: 'get', path: '/', handler: this.list});
    this.register({method: 'put', path: '/:offerId', handler: this.add});
    this.register({method: 'delete', path: '/:offerId', handler: this.remove});
  }

  private async list(request: Request, response: Response): Promise<void> {
    const user = await this.auth.required(request);
    const favorites = await this.offers.findFavorites(user.id);
    this.ok(response, favorites.map((offer) => offerResponse(request, offer)));
  }

  private async add(request: Request, response: Response): Promise<void> {
    const user = await this.auth.required(request);
    const id = offerId(request.params.offerId);
    await this.users.addFavorite(user.id, {offerId: id});
    const offer = await this.offers.findById(id, user.id);
    if (!offer) {
      throw new HttpError(StatusCodes.NOT_FOUND, 'Offer not found.');
    }
    this.ok(response, offerResponse(request, offer));
  }

  private async remove(request: Request, response: Response): Promise<void> {
    const user = await this.auth.required(request);
    await this.users.removeFavorite(user.id, {offerId: offerId(request.params.offerId)});
    this.noContent(response);
  }
}
