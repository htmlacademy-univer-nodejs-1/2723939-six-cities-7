import {OFFER_LIMITS, USER_LIMITS} from './offer-limits.js';

export const MOCK_TEXT_LENGTH = {
  title: OFFER_LIMITS.title,
  description: OFFER_LIMITS.description,
  authorName: USER_LIMITS.name,
  email: {min: 3, max: 254},
  imageUrl: {min: 1, max: 2048}
} as const;

export const TSV_CONTROL_CHARACTERS_PATTERN = /[\t\r\n]/;
export const TSV_LIST_SEPARATOR = ';';
