import {isObjectIdOrHexString} from 'mongoose';
import {ServiceError} from '../../shared/modules/service-error.js';

export function offerId(value: string): string {
  if (!isObjectIdOrHexString(value)) {
    throw new ServiceError('INVALID_ARGUMENT', 'Invalid offer identifier.');
  }
  return value;
}
