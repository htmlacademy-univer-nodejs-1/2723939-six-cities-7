import {NextFunction, Request, Response} from 'express';
import {StatusCodes} from 'http-status-codes';
import {Config} from '../../shared/libs/config/config.interface.js';
import {HttpError} from '../http/http-error.js';
import {Middleware} from '../http/middleware.interface.js';
import {deleteAvatar, saveAvatar} from './avatar-storage.js';

export class UploadAvatarMiddleware implements Middleware {
  constructor(private readonly config: Config) {}

  public async execute(request: Request, response: Response, next: NextFunction): Promise<void> {
    if (!request.file) {
      next(new HttpError(StatusCodes.BAD_REQUEST, 'Avatar is required.'));
      return;
    }
    const directory = this.config.get('UPLOAD_DIRECTORY');
    const avatar = await saveAvatar(request.file, directory);
    response.locals.uploadedAvatar = avatar;
    response.once('finish', () => {
      if (response.statusCode >= 400) {
        deleteAvatar(avatar, directory).catch(() => undefined);
      }
    });
    next();
  }
}
