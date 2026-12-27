import {CITIES, USER_TYPES} from './offer-values.js';
import {isEmail, length, isURL} from 'class-validator';
import {OFFER_LIMITS, URL_OPTIONS} from './offer-limits.js';
import {UserResponse} from '../types/user.type.js';
import {MockOffer, MockServerData} from '../types/mock-server-data.type.js';
import {
  MOCK_TEXT_LENGTH,
  TSV_CONTROL_CHARACTERS_PATTERN,
  TSV_LIST_SEPARATOR
} from './mock-data-validation.constants.js';


type TextLength = {min: number; max: number};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown, {min, max}: TextLength): value is string {
  return typeof value === 'string'
    && value.trim().length > 0
    && length(value, min, max)
    && !TSV_CONTROL_CHARACTERS_PATTERN.test(value);
}

function isImageUrl(value: unknown): value is string {
  return isText(value, MOCK_TEXT_LENGTH.imageUrl)
    && (isURL(value, URL_OPTIONS)
      || /^[\w-]+\.(?:jpg|jpeg|png|webp|svg)$/i.test(value));
}

function isAuthorEmail(value: unknown): value is string {
  return isText(value, MOCK_TEXT_LENGTH.email) && isEmail(value);
}

function isImages(value: unknown): value is MockOffer['images'] {
  return Array.isArray(value)
    && value.length === OFFER_LIMITS.images
    && value.every((image: unknown) => isImageUrl(image) && !image.includes(TSV_LIST_SEPARATOR));
}

function isAuthor(value: unknown): value is UserResponse {
  if (!isRecord(value)) {
    return false;
  }
  return isText(value.name, MOCK_TEXT_LENGTH.authorName)
    && isAuthorEmail(value.email)
    && USER_TYPES.some((type) => type === value.type)
    && (value.avatar === undefined || isImageUrl(value.avatar));
}

export function isMockOffer(value: unknown): value is MockOffer {
  if (!isRecord(value)) {
    return false;
  }
  return isText(value.title, MOCK_TEXT_LENGTH.title)
    && isText(value.description, MOCK_TEXT_LENGTH.description)
    && CITIES.some((city) => city === value.city)
    && isImageUrl(value.previewImage)
    && isImages(value.images)
    && isAuthor(value.author);
}

export function validateMockData(data: unknown): asserts data is MockServerData {
  if (!Array.isArray(data) || !data.length) {
    throw new Error('Mock server must return a non-empty array of offer templates.');
  }
  for (const [index, template] of data.entries()) {
    if (!isMockOffer(template)) {
      throw new Error(`Invalid mock offer template at index ${index}.`);
    }
  }
}
