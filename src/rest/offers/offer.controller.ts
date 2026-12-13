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
import {requestUser} from '../http/request-user.js';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {DocumentExistsMiddleware} from '../http/document-exists.middleware.js';
import {offerDetailsResponse, offerResponse} from '../http/response-objects.js';
import {offerId} from './offer-id.js';
import {
  createOfferData, CreateOfferRequestDto, resolveCity, updateOfferData, UpdateOfferRequestDto
} from './offer-request.dto.js';

@injectable()
export class OfferController extends Controller {
  constructor(
    @inject(Component.OfferService) private readonly offers: OfferService,
    @inject(Component.UserService) private readonly users: UserService
  ) {
    super('/offers');
    this.register({method: 'get', path: '/', handler: this.index});
    this.register({method: 'post', path: '/', handler: this.create, middleware: [new ValidateMiddleware(OfferRequestDto)]});
    this.register({method: 'get', path: '/premium', handler: this.premium});
    const objectId = new ObjectIdMiddleware('offerId');
    const exists = new DocumentExistsMiddleware(this.offers, 'offerId', 'Offer');
    this.register({method: 'get', path: '/:offerId', handler: this.show, middleware: [objectId, exists]});
    this.register({method: 'patch', path: '/:offerId', handler: this.update,
      middleware: [objectId, new ValidateMiddleware(OfferRequestDto, true), exists]});
    this.register({method: 'delete', path: '/:offerId', handler: this.delete, middleware: [objectId, exists]});
  }

  private async index(request: Request, response: Response): Promise<void> {
    const userId = request.get('X-User-Id') ? await requestUser(request, this.users) : undefined;
    const limit = request.query.limit;
    const count = typeof limit === 'string' ? Number(limit) : undefined;
    if (limit !== undefined && count === undefined) {
      throw new HttpError(StatusCodes.BAD_REQUEST, 'Limit must be a positive integer.');
    }
    const offers = await this.offers.find(count, userId);
    this.ok(response, offers.map((offer) => offerResponse(request, offer)));
  }

  private async premium(request: Request, response: Response): Promise<void> {
    const userId = request.get('X-User-Id') ? await requestUser(request, this.users) : undefined;
    const city = resolveCity(request.query.city);
    const offers = await this.offers.findPremiumByCity(city.name, userId);
    this.ok(response, offers.map((offer) => offerResponse(request, offer)));
  }

  private async show(request: Request, response: Response): Promise<void> {
    const userId = request.get('X-User-Id') ? await requestUser(request, this.users) : undefined;
    const offer = await this.offers.findById(offerId(request.params.offerId), userId);
    if (!offer) {
      throw new HttpError(StatusCodes.NOT_FOUND, 'Offer not found.');
    }
    this.ok(response, offerDetailsResponse(request, offer));
  }

  private async create(request: Request, response: Response): Promise<void> {
    const userId = await requestUser(request, this.users);
    const data: CreateOfferRequestDto = request.body ?? {};
    const offer = await this.offers.create(createOfferData(data, userId));
    this.created(response, offerDetailsResponse(request, offer));
  }

  private async update(request: Request, response: Response): Promise<void> {
    const userId = await requestUser(request, this.users);
    const data: UpdateOfferRequestDto = request.body ?? {};
    const offer = await this.offers.update(offerId(request.params.offerId), userId, updateOfferData(data));
    this.ok(response, offerDetailsResponse(request, offer));
  }

  private async delete(request: Request, response: Response): Promise<void> {
    const userId = await requestUser(request, this.users);
    await this.offers.delete(offerId(request.params.offerId), userId);
    this.noContent(response);
  }
}
