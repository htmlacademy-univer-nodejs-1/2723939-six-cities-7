import {CITIES, GOODS, HOUSING_TYPES, USER_TYPES} from './offer-values.js';
import {CityName, Offer} from '../types/offer.type.js';
import {UserResponse} from '../types/user.type.js';
import {isPublicationDate} from './publication-date.js';
import {OFFER_LIMITS} from './offer-limits.js';
import {isMockOffer} from './mock-data-validator.js';
import {TSV_LIST_SEPARATOR} from './mock-data-validation.constants.js';

export type ImportedOffer = Omit<Offer, 'authorId'> & {author: UserResponse};

export const TSV_HEADER = ['Title', 'Description', 'PublicationDate', 'City', 'PreviewImage',
  'Images', 'IsPremium', 'IsFavorite', 'Rating', 'Type', 'Rooms', 'Guests', 'Price', 'Goods',
  'AuthorName', 'AuthorEmail', 'AuthorAvatar', 'AuthorType', 'CommentsCount', 'Latitude', 'Longitude'].join('\t');

const TSV_COLUMN_COUNT = TSV_HEADER.split('\t').length;

export const CITY_COORDINATES: Record<CityName, [number, number]> = {
  [CityName.Paris]: [48.85661, 2.351499],
  [CityName.Cologne]: [50.938361, 6.959974],
  [CityName.Brussels]: [50.846557, 4.351697],
  [CityName.Amsterdam]: [52.370216, 4.895168],
  [CityName.Hamburg]: [53.550341, 10.000654],
  [CityName.Dusseldorf]: [51.225402, 6.776314]
};

function check(condition: boolean, field: string): void {
  if (!condition) {
    throw new Error(`Invalid ${field}`);
  }
}

function parseNumber(value: string, field: string): number {
  const number = Number(value);
  check(/^-?\d+(?:\.\d+)?$/.test(value) && Number.isFinite(number), field);
  return number;
}

function parseBoundedNumber(value: string, field: string, limits: {min: number; max: number}, integer = true): number {
  const number = parseNumber(value, field);
  check(number >= limits.min && number <= limits.max && (!integer || Number.isInteger(number)), field);
  return number;
}

function parseBoolean(value: string, field: string): boolean {
  check(value === 'true' || value === 'false', field);
  return value === 'true';
}

function parseEnum<T extends string>(value: string, values: T[], field: string): T {
  const result = values.find((item) => item === value);
  if (result === undefined) {
    throw new Error(`Invalid ${field}`);
  }
  return result;
}

export function parseOffer(line: string): ImportedOffer {
  const fields = line.split('\t');
  check(fields.length === TSV_COLUMN_COUNT, `column count (expected ${TSV_COLUMN_COUNT} tab-separated fields)`);
  const [title, description, date, cityName, previewImage, photos, premium, favorite,
    ratingValue, housing, rooms, guests, cost, amenities, name, email, avatar, userType,
    commentCount, latitude, longitude] = fields;
  const publicationDate = new Date(date);
  check(isPublicationDate(date), 'PublicationDate');
  const city = parseEnum(cityName, CITIES, 'City');
  const [cityLatitude, cityLongitude] = CITY_COORDINATES[city];
  const images = photos.split(TSV_LIST_SEPARATOR);
  const rating = parseNumber(ratingValue, 'Rating');
  const goods = amenities.split(TSV_LIST_SEPARATOR).map((good) => parseEnum(good, GOODS, 'Goods'));
  const commentsCount = parseNumber(commentCount, 'CommentsCount');
  const author = {
    name, email, ...(avatar ? {avatar} : {}), type: parseEnum(userType, USER_TYPES, 'AuthorType')
  };
  const template = {title, description, city, previewImage, images, author};
  if (!isMockOffer(template)) {
    throw new Error('Invalid offer text, image or author.');
  }
  check(new Set(goods).size === goods.length, 'Goods');
  check(commentsCount === 0, 'CommentsCount (expected 0)');
  check(favorite === 'false', 'IsFavorite (expected false)');
  const limits = OFFER_LIMITS.rating;
  check(rating >= limits.min && rating <= limits.max && Number.isInteger(rating * limits.scale), 'Rating');
  return {
    title, description, publicationDate,
    city: {name: city, latitude: cityLatitude, longitude: cityLongitude},
    previewImage, images: template.images,
    isPremium: parseBoolean(premium, 'IsPremium'),
    isFavorite: false,
    rating, type: parseEnum(housing, HOUSING_TYPES, 'Type'),
    bedrooms: parseBoundedNumber(rooms, 'Rooms', OFFER_LIMITS.bedrooms),
    maxAdults: parseBoundedNumber(guests, 'Guests', OFFER_LIMITS.maxAdults),
    price: parseBoundedNumber(cost, 'Price', OFFER_LIMITS.price), goods,
    author,
    commentsCount,
    location: {
      latitude: parseBoundedNumber(latitude, 'Latitude', OFFER_LIMITS.latitude, false),
      longitude: parseBoundedNumber(longitude, 'Longitude', OFFER_LIMITS.longitude, false)
    }
  };
}
