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
import {getOfferResponse} from '../http/response-objects.js';

@injectable()
export class FavoriteController extends Controller {
  constructor(
    @inject(Component.OfferService) private readonly offers: OfferService,
    @inject(Component.UserService) private readonly users: UserService,
    @inject(Component.SessionService) sessions: SessionService
  ) {
    super('/favorites');
    const authorized = new AuthMiddleware(sessions);
    this.register({method: 'get', path: '/', handler: this.list, middleware: [authorized]});
    const objectId = new ObjectIdMiddleware('offerId');
    this.register({method: 'put', path: '/:offerId', handler: this.add, middleware: [authorized, objectId]});
    this.register({method: 'delete', path: '/:offerId', handler: this.remove, middleware: [authorized, objectId]});
  }

  private async list(_request: Request, response: Response): Promise<void> {
    const userId = response.locals.user.id;
    const favorites = await this.offers.findFavorites(userId);
    Controller.sendOk(response, favorites.map((offer) => getOfferResponse(response.locals.publicUrl, offer)));
  }

  private async add(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user.id;
    const id = request.params.offerId;
    await this.users.addFavorite(userId, {offerId: id});
    const offer = await this.offers.findById(id, userId);
    if (!offer) {
      throw new HttpError(StatusCodes.NOT_FOUND, 'Offer not found.');
    }
    Controller.sendOk(response, getOfferResponse(response.locals.publicUrl, offer));
  }

  private async remove(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user.id;
    await this.users.removeFavorite(userId, {offerId: request.params.offerId});
    Controller.sendNoContent(response);
  }
}
