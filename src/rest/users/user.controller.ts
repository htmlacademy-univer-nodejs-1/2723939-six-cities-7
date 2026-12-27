import {Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {inject, injectable} from 'inversify';
import {CreateUserDto} from '../../shared/modules/user/dto/create-user.dto.js';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {Logger} from '../../shared/libs/logger/logger.interface.js';
import {Component} from '../../shared/types/component.enum.js';
import {Controller} from '../http/controller.js';
import {HttpError} from '../http/http-error.js';
import {getUserResponse} from '../http/response-objects.js';
import {deleteAvatar, parseAvatar, requireMultipart, saveAvatar} from './avatar-storage.js';
import {RegisterRequestDto} from '../http/request-dtos.js';
import {ValidateMiddleware} from '../http/validate.middleware.js';
import {Config} from '../../shared/libs/config/config.interface.js';
import {SessionService} from '../auth/session.service.js';
import {AuthMiddleware} from '../auth/auth.middleware.js';

type RegisterUserDto = Omit<CreateUserDto, 'avatar'>;

@injectable()
export class UserController extends Controller {
  constructor(
    @inject(Component.Logger) private readonly logger: Logger,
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
      middleware: [new AuthMiddleware(sessions), requireMultipart, parseAvatar]
    });
  }

  private async create(request: Request, response: Response): Promise<void> {
    if (response.locals.user) {
      throw new HttpError(StatusCodes.FORBIDDEN, 'Registration is only available to anonymous clients.');
    }
    const data: RegisterUserDto = request.body;
    const avatar = request.file && await saveAvatar(request.file, this.config.get('UPLOAD_DIRECTORY'));
    const user = await this.saveAvatarChange(avatar, () => this.users.create({...data, avatar}));
    Controller.sendCreated(response, getUserResponse(response.locals.publicUrl, user));
  }

  private async saveAvatarChange<T>(avatar: string | undefined, save: () => Promise<T>): Promise<T> {
    try {
      return await save();
    } catch (error) {
      if (avatar) {
        await this.cleanAvatar(avatar);
      }
      throw error;
    }
  }

  private async updateAvatar(request: Request, response: Response): Promise<void> {
    if (!request.file || Object.keys(request.body).length) {
      throw new HttpError(StatusCodes.BAD_REQUEST, 'Only an avatar file is required.');
    }
    const avatar = await saveAvatar(request.file, this.config.get('UPLOAD_DIRECTORY'));
    const {user, previousAvatar} = await this.saveAvatarChange(avatar, async () => {
      const updated = await this.users.updateAvatar(response.locals.user.id, avatar);
      if (!updated) {
        throw new HttpError(StatusCodes.NOT_FOUND, 'User not found.');
      }
      return updated;
    });
    await this.cleanAvatar(previousAvatar);
    Controller.sendOk(response, getUserResponse(response.locals.publicUrl, user));
  }

  private async cleanAvatar(path: string): Promise<void> {
    try {
      await deleteAvatar(path, this.config.get('UPLOAD_DIRECTORY'));
    } catch (error) {
      this.logger.error('Failed to remove an obsolete avatar. Retrying cleanup.', error);
      const timer = setTimeout(async () => {
        try {
          await deleteAvatar(path, this.config.get('UPLOAD_DIRECTORY'));
        } catch (retryError) {
          this.logger.error('Avatar cleanup failed. Run the maintenance command.', retryError);
        }
      }, 1000);
      timer.unref();
    }
  }
}
