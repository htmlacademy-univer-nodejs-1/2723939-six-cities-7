import {mkdir, rm, writeFile} from 'node:fs/promises';
import {extname, join, resolve} from 'node:path';
import {RequestHandler} from 'express';
import {StatusCodes} from 'http-status-codes';
import multer from 'multer';
import {extension} from 'mime-types';
import {nanoid} from 'nanoid';
import {HttpError} from '../http/http-error.js';

const AVATAR_MAX_SIZE = 5 * 1024 * 1024;

export const avatarDirectory = (uploadDirectory: string): string => resolve(uploadDirectory, 'avatars');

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
    const fileExtension = extname(file.originalname).toLowerCase();
    if ((fileExtension === '.jpg' && file.mimetype === 'image/jpeg') ||
      (fileExtension === '.png' && file.mimetype === 'image/png')) {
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

export async function saveAvatar(file: Express.Multer.File, uploadDirectory: string): Promise<string> {
  const suffix = extension(file.mimetype);
  if (!suffix) {
    throw new HttpError(StatusCodes.UNSUPPORTED_MEDIA_TYPE, 'Unsupported avatar format.');
  }
  const filename = `${nanoid()}.${suffix}`;
  const directory = avatarDirectory(uploadDirectory);
  await mkdir(directory, {recursive: true});
  await writeFile(join(directory, filename), file.buffer, {flag: 'wx'});
  return `avatars/${filename}`;
}

export async function deleteAvatar(avatar: string, uploadDirectory: string): Promise<void> {
  await rm(join(resolve(uploadDirectory), avatar), {force: true});
}
