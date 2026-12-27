import {Expose, plainToInstance, Type} from 'class-transformer';
import {OfferDetails, OfferSummary} from '../../shared/modules/offer/offer-view.type.js';
import {UserView} from '../../shared/modules/user/user-view.type.js';
import {City, HousingType, Location} from '../../types/offer.type.js';
import {UserType} from '../../types/user.type.js';
import {CommentView} from '../../shared/modules/comment/comment-view.type.js';

const RESPONSE_OPTIONS = {excludeExtraneousValues: true};

export class UserResponse {
  @Expose() id!: string;
  @Expose() name!: string;
  @Expose() email!: string;
  @Expose() avatar!: string;
  @Expose() type!: UserType;
}

export class OfferResponse {
  @Expose() id!: string;
  @Expose() title!: string;
  @Expose() price!: number;
  @Expose() type!: HousingType;
  @Expose() publicationDate!: Date;
  @Expose() city!: City;
  @Expose() previewImage!: string;
  @Expose() isFavorite!: boolean;
  @Expose() isPremium!: boolean;
  @Expose() rating!: number;
  @Expose() commentsCount!: number;
}

export class OfferDetailsResponse extends OfferResponse {
  @Expose() description!: string;
  @Expose() images!: string[];
  @Expose() bedrooms!: number;
  @Expose() maxAdults!: number;
  @Expose() goods!: string[];
  @Expose() location!: Location;

  @Expose()
  @Type(() => UserResponse)
    author!: UserResponse;
}

export function getCommentResponse(baseUrl: string, comment: CommentView): object {
  return {
    id: comment.id,
    text: comment.text,
    rating: comment.rating,
    publicationDate: comment.publicationDate,
    author: getUserResponse(baseUrl, comment.author)
  };
}

function getStaticUrl(baseUrl: string, value: string): string {
  if (/^https?:\/\//i.test(value)) {
    return value;
  }
  const segments = value.split('/').map(encodeURIComponent).join('/');
  return new URL(`/static/${segments}`, baseUrl).href;
}

export function getUserResponse(baseUrl: string, user: UserView): UserResponse {
  return plainToInstance(UserResponse, {...user, avatar: getStaticUrl(baseUrl, user.avatar)}, RESPONSE_OPTIONS);
}

export function getOfferResponse(baseUrl: string, data: OfferSummary): OfferResponse {
  return plainToInstance(OfferResponse, {...data, previewImage: getStaticUrl(baseUrl, data.previewImage)}, RESPONSE_OPTIONS);
}

export function getOfferDetailsResponse(baseUrl: string, data: OfferDetails): OfferDetailsResponse {
  return plainToInstance(OfferDetailsResponse, {
    ...data,
    previewImage: getStaticUrl(baseUrl, data.previewImage),
    images: data.images.map((image) => getStaticUrl(baseUrl, image)),
    author: getUserResponse(baseUrl, data.author)
  }, RESPONSE_OPTIONS);
}
