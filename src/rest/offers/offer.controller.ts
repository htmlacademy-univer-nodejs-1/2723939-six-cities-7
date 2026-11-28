import {Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {OfferService} from '../../shared/modules/offer/offer-service.interface.js';
import {Component} from '../../shared/types/component.enum.js';
import {RequestAuth} from '../auth/request-auth.js';
import {SessionService} from '../auth/session.service.js';
import {Controller} from '../http/controller.js';
import {HttpError} from '../http/http-error.js';
import {offerDetailsResponse, offerResponse} from '../http/response-objects.js';
import {offerId} from './offer-id.js';
import {
  createOfferData, CreateOfferRequestDto, resolveCity, updateOfferData, UpdateOfferRequestDto
} from './offer-request.dto.js';

@injectable()
export class OfferController extends Controller {
  private readonly auth: RequestAuth;

  constructor(
    @inject(Component.OfferService) private readonly offers: OfferService,
    @inject(Component.SessionService) sessions: SessionService
  ) {
    super('/offers');
    this.auth = new RequestAuth(sessions);
    this.register({method: 'get', path: '/', handler: this.list});
    this.register({method: 'post', path: '/', handler: this.create});
    this.register({method: 'get', path: '/premium', handler: this.premium});
    this.register({method: 'get', path: '/:offerId', handler: this.details});
    this.register({method: 'patch', path: '/:offerId', handler: this.update});
    this.register({method: 'delete', path: '/:offerId', handler: this.remove});
  }

  private async list(request: Request, response: Response): Promise<void> {
    const user = await this.auth.optional(request);
    const limit = request.query.limit;
    const count = typeof limit === 'string' ? Number(limit) : undefined;
    if (limit !== undefined && count === undefined) {
      throw new HttpError(StatusCodes.BAD_REQUEST, 'Limit must be a positive integer.');
    }
    const offers = await this.offers.find(count, user?.id);
    this.ok(response, offers.map((offer) => offerResponse(request, offer)));
  }

  private async premium(request: Request, response: Response): Promise<void> {
    const user = await this.auth.optional(request);
    const city = resolveCity(request.query.city);
    const offers = await this.offers.findPremiumByCity(city.name, user?.id);
    this.ok(response, offers.map((offer) => offerResponse(request, offer)));
  }

  private async details(request: Request, response: Response): Promise<void> {
    const user = await this.auth.optional(request);
    const offer = await this.offers.findById(offerId(request.params.offerId), user?.id);
    if (!offer) {
      throw new HttpError(StatusCodes.NOT_FOUND, 'Offer not found.');
    }
    this.ok(response, offerDetailsResponse(request, offer));
  }

  private async create(request: Request, response: Response): Promise<void> {
    const user = await this.auth.required(request);
    const data: CreateOfferRequestDto = request.body ?? {};
    const offer = await this.offers.create(createOfferData(data, user.id));
    this.created(response, offerDetailsResponse(request, offer));
  }

  private async update(request: Request, response: Response): Promise<void> {
    const user = await this.auth.required(request);
    const data: UpdateOfferRequestDto = request.body ?? {};
    const offer = await this.offers.update(offerId(request.params.offerId), user.id, updateOfferData(data));
    this.ok(response, offerDetailsResponse(request, offer));
  }

  private async remove(request: Request, response: Response): Promise<void> {
    const user = await this.auth.required(request);
    await this.offers.delete(offerId(request.params.offerId), user.id);
    this.noContent(response);
  }
}
