import {ErrorRequestHandler} from 'express';
import {StatusCodes} from 'http-status-codes';
import mongoose from 'mongoose';
import {Logger} from '../../shared/libs/logger/logger.interface.js';
import {ServiceError, ServiceErrorCode} from '../../shared/modules/service-error.js';
import {HttpError} from './http-error.js';

const serviceStatus: Record<ServiceErrorCode, number> = {
  INVALID_ARGUMENT: StatusCodes.BAD_REQUEST,
  FORBIDDEN: StatusCodes.FORBIDDEN,
  NOT_FOUND: StatusCodes.NOT_FOUND
};

function requestError(error: unknown): HttpError | undefined {
  if (error instanceof HttpError) {
    return error;
  }
  if (error instanceof ServiceError) {
    return new HttpError(serviceStatus[error.code], error.message);
  }
  if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
    return new HttpError(StatusCodes.CONFLICT, 'Email already registered.');
  }
  if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
    return new HttpError(StatusCodes.BAD_REQUEST, 'Invalid request data.');
  }
  if (error && typeof error === 'object' && 'type' in error) {
    if (error.type === 'entity.parse.failed') {
      return new HttpError(StatusCodes.BAD_REQUEST, 'Invalid JSON.');
    }
    if (error.type === 'entity.too.large') {
      return new HttpError(StatusCodes.REQUEST_TOO_LONG, 'Request body is too large.');
    }
  }
  return undefined;
}

export function createExceptionFilter(logger: Logger): ErrorRequestHandler {
  return (error: unknown, request, response, next) => {
    const expected = requestError(error);
    if (expected) {
      logger.warn(`HTTP ${request.method} failed with status ${expected.status}.`);
    } else {
      logger.error(`HTTP ${request.method} failed with status 500.`, error);
    }
    if (response.headersSent) {
      next(error);
      return;
    }
    response.status(expected?.status ?? StatusCodes.INTERNAL_SERVER_ERROR)
      .json({message: expected?.message ?? 'Internal server error.'});
  };
}
