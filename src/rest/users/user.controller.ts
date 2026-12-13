import {Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {CreateUserDto} from '../../shared/modules/user/dto/create-user.dto.js';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {UserView} from '../../shared/modules/user/user-view.type.js';
import {Component} from '../../shared/types/component.enum.js';
import {Controller} from '../http/controller.js';
import {HttpError} from '../http/http-error.js';
import {userResponse} from '../http/response-objects.js';
import {deleteAvatar, parseAvatar, requireMultipart, saveAvatar} from './avatar-storage.js';
import {RegisterRequestDto} from '../http/request-dtos.js';
import {ValidateMiddleware} from '../http/validate.middleware.js';
import {Config} from '../../shared/libs/config/config.interface.js';
import {UploadAvatarMiddleware} from './upload-avatar.middleware.js';
import {SessionService} from '../auth/session.service.js';
import {AuthMiddleware} from '../auth/auth.middleware.js';

type RegisterUserDto = Omit<CreateUserDto, 'avatar'>;

@injectable()
export class UserController extends Controller {
  constructor(
    @inject(Component.UserService) private readonly users: UserService,
    @inject(Component.Config) private readonly config: Config,
    @inject(Component.SessionService) sessions: SessionService
  ) {
    super('/users');
    this.register({
      method: 'post', path: '/', handler: this.create,
      middleware: [new AuthMiddleware(sessions, false), requireMultipart, parseAvatar,
        new ValidateMiddleware(RegisterRequestDto)]
    });
    this.register({
      method: 'post', path: '/avatar', handler: this.updateAvatar,
      middleware: [new AuthMiddleware(sessions), requireMultipart, parseAvatar,
        new UploadAvatarMiddleware(this.config)]
    });
  }

  private async create(request: Request, response: Response): Promise<void> {
    if (response.locals.user) {
      throw new HttpError(StatusCodes.FORBIDDEN, 'Registration is only available to anonymous clients.');
    }
    const data: RegisterUserDto = request.body;
    if (typeof data.password !== 'string') {
      throw new HttpError(StatusCodes.BAD_REQUEST, 'Password is required.');
    }
    const avatar = request.file && await saveAvatar(request.file, this.config.get('UPLOAD_DIRECTORY'));
    const user = await this.saveUser({...data, avatar});
    this.created(response, userResponse(request, user));
  }

  private async saveUser(data: CreateUserDto): Promise<UserView> {
    try {
      return await this.users.create(data);
    } catch (error) {
      if (data.avatar) {
        await deleteAvatar(data.avatar, this.config.get('UPLOAD_DIRECTORY'));
      }
      throw error;
    }
  }

  private async updateAvatar(request: Request, response: Response): Promise<void> {
    const avatar = response.locals.uploadedAvatar as string;
    const user = await this.users.updateAvatar(response.locals.user.id, avatar);
    if (!user) {
      throw new HttpError(StatusCodes.NOT_FOUND, 'User not found.');
    }
    this.ok(response, userResponse(request, user));
  }
}
