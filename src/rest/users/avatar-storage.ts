import {randomUUID} from 'node:crypto';
import {mkdir, rm, writeFile} from 'node:fs/promises';
import {extname, join, resolve} from 'node:path';
import {RequestHandler} from 'express';
import {StatusCodes} from 'http-status-codes';
import multer from 'multer';
import {HttpError} from '../http/http-error.js';

const AVATAR_MAX_SIZE = 5 * 1024 * 1024;

export const avatarDirectory = (): string => resolve('uploads', 'avatars');

export const requireMultipart: RequestHandler = (request, _response, next) => {
  if (!request.is('multipart/form-data')) {
    next(new HttpError(StatusCodes.UNSUPPORTED_MEDIA_TYPE, 'Expected multipart/form-data.'));
    return;
  }
  next();
};

const avatarUpload = multer({
  limits: {fileSize: AVATAR_MAX_SIZE, files: 1},
  fileFilter(_request, file, callback) {
    const extension = extname(file.originalname).toLowerCase();
    if ((extension === '.jpg' && file.mimetype === 'image/jpeg') ||
      (extension === '.png' && file.mimetype === 'image/png')) {
      callback(null, true);
      return;
    }
    callback(new HttpError(StatusCodes.UNSUPPORTED_MEDIA_TYPE, 'Avatar must be a JPG or PNG image.'));
  }
}).single('avatar');

export const parseAvatar: RequestHandler = (request, response, next) => {
  avatarUpload(request, response, (error: unknown) => {
    if (!error || error instanceof HttpError) {
      next(error);
      return;
    }
    next(new HttpError(StatusCodes.BAD_REQUEST, 'Invalid multipart registration.'));
  });
};

export async function saveAvatar(file: Express.Multer.File): Promise<string> {
  const filename = `${randomUUID()}${extname(file.originalname).toLowerCase()}`;
  const directory = avatarDirectory();
  await mkdir(directory, {recursive: true});
  await writeFile(join(directory, filename), file.buffer, {flag: 'wx'});
  return `avatars/${filename}`;
}

export async function deleteAvatar(avatar: string): Promise<void> {
  await rm(join(avatarDirectory(), '..', avatar), {force: true});
}
