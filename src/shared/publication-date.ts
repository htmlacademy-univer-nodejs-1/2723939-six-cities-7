import {isISO8601} from 'class-validator';

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function isPublicationDate(value: string): boolean {
  return DATE_TIME.test(value) && isISO8601(value, {strict: true}) && Number.isFinite(Date.parse(value));
}
