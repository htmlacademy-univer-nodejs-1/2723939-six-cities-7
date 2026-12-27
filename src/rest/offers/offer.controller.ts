import {Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {OfferService} from '../../shared/modules/offer/offer-service.interface.js';
import {Component} from '../../shared/types/component.enum.js';
import {Controller} from '../http/controller.js';
import {HttpError} from '../http/http-error.js';
import {ObjectIdMiddleware} from '../http/object-id.middleware.js';
import {OfferRequestDto} from '../http/request-dtos.js';
import {ValidateMiddleware} from '../http/validate.middleware.js';
import {AuthMiddleware} from '../auth/auth.middleware.js';
import {SessionService} from '../auth/session.service.js';
import {getOfferDetailsResponse, getOfferResponse} from '../http/response-objects.js';
import {
  createOfferData, CreateOfferRequestDto, resolveCity, updateOfferData, UpdateOfferRequestDto
} from './offer-request.dto.js';

@injectable()
export class OfferController extends Controller {
  constructor(
    @inject(Component.OfferService) private readonly offers: OfferService,
    @inject(Component.SessionService) sessions: SessionService
  ) {
    super('/offers');
    const optional = new AuthMiddleware(sessions, false);
    const authorized = new AuthMiddleware(sessions);
    this.register({method: 'get', path: '/', handler: this.list, middleware: [optional]});
    this.register({method: 'post', path: '/', handler: this.create,
      middleware: [authorized, new ValidateMiddleware(OfferRequestDto)]});
    this.register({method: 'get', path: '/premium', handler: this.listPremium, middleware: [optional]});
    const objectId = new ObjectIdMiddleware('offerId');
    this.register({method: 'get', path: '/:offerId', handler: this.getDetails, middleware: [objectId, optional]});
    this.register({method: 'patch', path: '/:offerId', handler: this.update,
      middleware: [authorized, objectId, new ValidateMiddleware(OfferRequestDto, true)]});
    this.register({method: 'delete', path: '/:offerId', handler: this.remove, middleware: [authorized, objectId]});
  }

  private async list(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user?.id;
    const limit = request.query.limit;
    if (limit !== undefined && (typeof limit !== 'string' || !/^\d+$/.test(limit))) {
      throw new HttpError(StatusCodes.BAD_REQUEST, 'Limit must be a positive integer.');
    }
    const count = limit === undefined ? undefined : Number(limit);
    const offers = await this.offers.find(count, userId);
    Controller.sendOk(response, offers.map((offer) => getOfferResponse(response.locals.publicUrl, offer)));
  }

  private async listPremium(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user?.id;
    const city = resolveCity(request.query.city);
    const offers = await this.offers.findPremiumByCity(city.name, userId);
    Controller.sendOk(response, offers.map((offer) => getOfferResponse(response.locals.publicUrl, offer)));
  }

  private async getDetails(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user?.id;
    const offer = await this.offers.findById(request.params.offerId, userId);
    if (!offer) {
      throw new HttpError(StatusCodes.NOT_FOUND, 'Offer not found.');
    }
    Controller.sendOk(response, getOfferDetailsResponse(response.locals.publicUrl, offer));
  }

  private async create(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user.id;
    const data: CreateOfferRequestDto = request.body;
    const offer = await this.offers.create(createOfferData(data, userId));
    Controller.sendCreated(response, getOfferDetailsResponse(response.locals.publicUrl, offer));
  }

  private async update(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user.id;
    const data: UpdateOfferRequestDto = request.body;
    const offer = await this.offers.update(request.params.offerId, userId, updateOfferData(data));
    Controller.sendOk(response, getOfferDetailsResponse(response.locals.publicUrl, offer));
  }

  private async remove(request: Request, response: Response): Promise<void> {
    const userId = response.locals.user.id;
    await this.offers.delete(request.params.offerId, userId);
    Controller.sendNoContent(response);
  }
}
