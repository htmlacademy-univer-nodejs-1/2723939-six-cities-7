import {Type} from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, ValidateBy, IsDefined,
  IsEmail, IsEnum, IsInt, IsLatitude, IsLongitude, IsNumber, IsObject,
  IsString, IsUrl, Length, Matches, Max, Min, ValidateNested
} from 'class-validator';
import {CityName, GoodsType, HousingType, Offer} from '../../types/offer.type.js';
import {UserType} from '../../types/user.type.js';
import {COMMENT_LIMITS, OFFER_LIMITS, URL_OPTIONS, USER_LIMITS} from '../../shared/offer-limits.js';

import {isPublicationDate} from '../../shared/publication-date.js';

export class RegisterRequestDto {
  @IsString() @Matches(/\S/) @Length(USER_LIMITS.name.min, USER_LIMITS.name.max) name!: string;
  @IsEmail() email!: string;
  @IsString() @Length(USER_LIMITS.password.min, USER_LIMITS.password.max) password!: string;
  @IsEnum(UserType) type!: UserType;
}

export class LoginRequestDto {
  @IsEmail() email!: string;
  @IsString() @Length(USER_LIMITS.password.min, USER_LIMITS.password.max) password!: string;
}

export class CommentRequestDto {
  @IsString() @Matches(/\S/) @Length(COMMENT_LIMITS.text.min, COMMENT_LIMITS.text.max) text!: string;
  @IsInt() @Min(COMMENT_LIMITS.rating.min) @Max(COMMENT_LIMITS.rating.max) rating!: number;
}

export class LocationDto {
  @IsDefined() @IsNumber() @IsLatitude() latitude!: number;
  @IsDefined() @IsNumber() @IsLongitude() longitude!: number;
}

export class OfferRequestDto {
  @IsString() @Matches(/\S/) @Length(OFFER_LIMITS.title.min, OFFER_LIMITS.title.max) title!: string;
  @IsString() @Matches(/\S/) @Length(OFFER_LIMITS.description.min, OFFER_LIMITS.description.max) description!: string;
  @ValidateBy({name: 'publicationDate', validator: {validate: isPublicationDate}})
    publicationDate!: string;

  @IsEnum(CityName) city!: CityName;
  @IsUrl(URL_OPTIONS) previewImage!: string;

  @IsArray() @ArrayMinSize(OFFER_LIMITS.images) @ArrayMaxSize(OFFER_LIMITS.images)
  @IsUrl(URL_OPTIONS, {each: true}) images!: Offer['images'];

  @IsBoolean() isPremium!: boolean;
  @IsEnum(HousingType) type!: HousingType;
  @IsInt() @Min(OFFER_LIMITS.bedrooms.min) @Max(OFFER_LIMITS.bedrooms.max) bedrooms!: number;
  @IsInt() @Min(OFFER_LIMITS.maxAdults.min) @Max(OFFER_LIMITS.maxAdults.max) maxAdults!: number;
  @IsInt() @Min(OFFER_LIMITS.price.min) @Max(OFFER_LIMITS.price.max) price!: number;
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsEnum(GoodsType, {each: true}) goods!: GoodsType[];
  @IsObject() @ValidateNested() @Type(() => LocationDto) location!: LocationDto;
}
