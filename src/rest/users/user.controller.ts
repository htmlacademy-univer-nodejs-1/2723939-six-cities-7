import {Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {CreateUserDto} from '../../shared/modules/user/dto/create-user.dto.js';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {UserView} from '../../shared/modules/user/user-view.type.js';
import {Component} from '../../shared/types/component.enum.js';
import {RequestAuth} from '../auth/request-auth.js';
import {SessionService} from '../auth/session.service.js';
import {Controller} from '../http/controller.js';
import {HttpError} from '../http/http-error.js';
import {userResponse} from '../http/response-objects.js';
import {deleteAvatar, parseAvatar, requireMultipart, saveAvatar} from './avatar-storage.js';

type RegisterUserDto = Omit<CreateUserDto, 'avatar'>;

@injectable()
export class UserController extends Controller {
  private readonly auth: RequestAuth;

  constructor(
    @inject(Component.UserService) private readonly users: UserService,
    @inject(Component.SessionService) sessions: SessionService
  ) {
    super('/users');
    this.auth = new RequestAuth(sessions);
    this.register({
      method: 'post', path: '/', handler: this.create, middleware: [requireMultipart, parseAvatar]
    });
  }

  private async create(request: Request, response: Response): Promise<void> {
    if (await this.auth.optional(request)) {
      throw new HttpError(StatusCodes.FORBIDDEN, 'Registration is only available to anonymous clients.');
    }
    const data: RegisterUserDto = request.body;
    if (typeof data.password !== 'string') {
      throw new HttpError(StatusCodes.BAD_REQUEST, 'Password is required.');
    }
    const avatar = request.file && await saveAvatar(request.file);
    const user = await this.saveUser({...data, avatar});
    this.created(response, userResponse(request, user));
  }

  private async saveUser(data: CreateUserDto): Promise<UserView> {
    try {
      return await this.users.create(data);
    } catch (error) {
      if (data.avatar) {
        await deleteAvatar(data.avatar);
      }
      throw error;
    }
  }
}
