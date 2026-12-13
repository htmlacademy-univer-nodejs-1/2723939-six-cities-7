import {Request, Response} from 'express';
import {inject, injectable} from 'inversify';
import {CommentService} from '../../shared/modules/comment/comment-service.interface.js';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {Component} from '../../shared/types/component.enum.js';
import {Controller} from '../http/controller.js';
import {ObjectIdMiddleware} from '../http/object-id.middleware.js';
import {CommentRequestDto} from '../http/request-dtos.js';
import {requestUser} from '../http/request-user.js';
import {commentResponse} from '../http/response-objects.js';
import {ValidateMiddleware} from '../http/validate.middleware.js';
import {DocumentExistsMiddleware} from '../http/document-exists.middleware.js';
import {OfferService} from '../../shared/modules/offer/offer-service.interface.js';

@injectable()
export class CommentController extends Controller {
  constructor(
    @inject(Component.CommentService) private readonly comments: CommentService,
    @inject(Component.UserService) private readonly users: UserService,
    @inject(Component.OfferService) offers: OfferService
  ) {
    super('/offers/:offerId/comments');
    const id = new ObjectIdMiddleware('offerId');
    const exists = new DocumentExistsMiddleware(offers, 'offerId', 'Offer');
    this.register({method: 'get', path: '/', handler: this.index, middleware: [id, exists]});
    this.register({method: 'post', path: '/', handler: this.create,
      middleware: [id, new ValidateMiddleware(CommentRequestDto), exists]});
  }

  private async index(request: Request, response: Response): Promise<void> {
    const comments = await this.comments.findByOfferId(request.params.offerId);
    this.ok(response, comments.map((comment) => commentResponse(request, comment)));
  }

  private async create(request: Request, response: Response): Promise<void> {
    const authorId = await requestUser(request, this.users);
    const data: CommentRequestDto = request.body;
    const comment = await this.comments.create({...data, authorId, offerId: request.params.offerId});
    this.created(response, commentResponse(request, comment));
  }
}
