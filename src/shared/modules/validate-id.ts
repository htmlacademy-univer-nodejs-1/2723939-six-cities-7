import {isObjectIdOrHexString} from 'mongoose';
import {ServiceError} from './service-error.js';

export function requireId(id: string): void {
  if (!isObjectIdOrHexString(id)) {
    throw new ServiceError('INVALID_ARGUMENT', 'Invalid document identifier.');
  }
}
