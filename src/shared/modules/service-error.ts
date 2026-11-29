export type ServiceErrorCode = 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_ARGUMENT';

export class ServiceError extends Error {
  constructor(public readonly code: ServiceErrorCode, message: string) {
    super(message);
    this.name = 'ServiceError';
  }
}
