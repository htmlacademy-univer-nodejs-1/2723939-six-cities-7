import {Request} from 'express';
import {StatusCodes} from 'http-status-codes';
import {isObjectIdOrHexString} from 'mongoose';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {HttpError} from './http-error.js';

export async function requestUser(request: Request, users: UserService): Promise<string> {
  const id = request.get('X-User-Id');
  if (!id || !isObjectIdOrHexString(id)) {
    throw new HttpError(StatusCodes.BAD_REQUEST, 'A valid X-User-Id is required.');
  }
  if (!await users.findById(id)) {
    throw new HttpError(StatusCodes.NOT_FOUND, 'User not found.');
  }
  return id;
}
