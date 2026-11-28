import {CITY_COORDINATES} from '../../shared/offer-parser.js';
import {CreateOfferDto} from '../../shared/modules/offer/dto/create-offer.dto.js';
import {UpdateOfferDto} from '../../shared/modules/offer/dto/update-offer.dto.js';
import {ServiceError} from '../../shared/modules/service-error.js';
import {City, CityName} from '../../types/offer.type.js';

export type CreateOfferRequestDto = Omit<CreateOfferDto, 'authorId' | 'city' | 'publicationDate'> & {
  city: CityName;
  publicationDate: string;
};

export type UpdateOfferRequestDto = Partial<CreateOfferRequestDto>;

export function resolveCity(name: unknown): City {
  if (typeof name !== 'string' || !Object.hasOwn(CITY_COORDINATES, name)) {
    throw new ServiceError('INVALID_ARGUMENT', 'Unknown city.');
  }
  const [latitude, longitude] = CITY_COORDINATES[name as CityName];
  return {name: name as CityName, latitude, longitude};
}

export function createOfferData(data: CreateOfferRequestDto, authorId: string): CreateOfferDto {
  return {...data, authorId, city: resolveCity(data.city), publicationDate: new Date(data.publicationDate)};
}

export function updateOfferData(data: UpdateOfferRequestDto): UpdateOfferDto {
  const {city, publicationDate, ...fields} = data;
  return {
    ...fields,
    ...(city === undefined ? {} : {city: resolveCity(city)}),
    ...(publicationDate === undefined ? {} : {publicationDate: new Date(publicationDate)})
  };
}
