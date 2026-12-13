import {Expose, plainToInstance, Type} from 'class-transformer';
import {Request} from 'express';
import {OfferDetails, OfferSummary} from '../../shared/modules/offer/offer-view.type.js';
import {UserView} from '../../shared/modules/user/user-view.type.js';
import {City, HousingType, Location} from '../../types/offer.type.js';
import {UserType} from '../../types/user.type.js';
import {CommentView} from '../../shared/modules/comment/comment-view.type.js';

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

const responseOptions = {excludeExtraneousValues: true};

export function commentResponse(request: Request, comment: CommentView): object {
  return {
    id: comment.id,
    text: comment.text,
    rating: comment.rating,
    publicationDate: comment.publicationDate,
    author: userResponse(request, comment.author)
  };
}

function staticUrl(request: Request, value: string): string {
  if (/^https?:\/\//i.test(value)) {
    return value;
  }
  return `${request.protocol}://${request.get('host')}/static/${value.split('/').map(encodeURIComponent).join('/')}`;
}

export function userResponse(request: Request, user: UserView): UserResponse {
  return plainToInstance(UserResponse, {...user, avatar: staticUrl(request, user.avatar)}, responseOptions);
}

export function offerResponse(request: Request, data: OfferSummary): OfferResponse {
  return plainToInstance(OfferResponse, {...data, previewImage: staticUrl(request, data.previewImage)}, responseOptions);
}

export function offerDetailsResponse(request: Request, data: OfferDetails): OfferDetailsResponse {
  return plainToInstance(OfferDetailsResponse, {
    ...data,
    previewImage: staticUrl(request, data.previewImage),
    images: data.images.map((image) => staticUrl(request, image)),
    author: userResponse(request, data.author)
  }, responseOptions);
}
