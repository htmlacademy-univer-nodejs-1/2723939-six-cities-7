import {GOODS, HOUSING_TYPES} from './offer-values.js';
import {MockServerData} from '../types/mock-server-data.type.js';
import {CITY_COORDINATES, ImportedOffer} from './offer-parser.js';
import {getRandomInteger, getRandomItem, getRandomItems} from './random.js';
import {OFFER_LIMITS} from './offer-limits.js';

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const COORDINATE_OFFSET = {min: -1000, max: 1000, divisor: 100000, precision: 6} as const;

function generateCoordinate(center: number): number {
  const {min, max, divisor, precision} = COORDINATE_OFFSET;
  return Number((center + getRandomInteger(min, max) / divisor).toFixed(precision));
}

export class OfferGenerator {
  constructor(private readonly templates: MockServerData) {}

  public generate(): ImportedOffer {
    const template = getRandomItem(this.templates);
    const [latitude, longitude] = CITY_COORDINATES[template.city];
    const {rating, bedrooms, maxAdults, price} = OFFER_LIMITS;
    return {
      ...template,
      publicationDate: new Date(Date.now() - getRandomInteger(0, MAX_AGE_MS)),
      city: {name: template.city, latitude, longitude},
      isPremium: Boolean(getRandomInteger(0, 1)),
      isFavorite: false,
      rating: getRandomInteger(rating.min * rating.scale, rating.max * rating.scale) / rating.scale,
      type: getRandomItem(HOUSING_TYPES),
      bedrooms: getRandomInteger(bedrooms.min, bedrooms.max),
      maxAdults: getRandomInteger(maxAdults.min, maxAdults.max),
      price: getRandomInteger(price.min, price.max),
      goods: getRandomItems(GOODS),
      commentsCount: 0,
      location: {
        latitude: generateCoordinate(latitude),
        longitude: generateCoordinate(longitude)
      }
    };
  }
}
