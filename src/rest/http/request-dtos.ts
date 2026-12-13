import {Type} from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsDefined,
  IsEmail, IsEnum, IsInt, IsLatitude, IsLongitude, IsNumber, IsObject,
  IsString, IsUrl, Length, Max, Min, ValidateNested
} from 'class-validator';
import {CityName, GoodsType, HousingType} from '../../types/offer.type.js';
import {UserType} from '../../types/user.type.js';

export class RegisterRequestDto {
  @IsString() @Length(1, 15) name!: string;
  @IsEmail() email!: string;
  @IsString() @Length(6, 12) password!: string;
  @IsEnum(UserType) type!: UserType;
}

export class LoginRequestDto {
  @IsEmail() email!: string;
  @IsString() @Length(6, 12) password!: string;
}

export class CommentRequestDto {
  @IsString() @Length(5, 1024) text!: string;
  @IsInt() @Min(1) @Max(5) rating!: number;
}

export class LocationDto {
  @IsDefined() @IsNumber() @IsLatitude() latitude!: number;
  @IsDefined() @IsNumber() @IsLongitude() longitude!: number;
}

export class OfferRequestDto {
  @IsString() @Length(10, 100) title!: string;
  @IsString() @Length(20, 1024) description!: string;
  @IsDateString() publicationDate!: string;
  @IsEnum(CityName) city!: CityName;
  @IsUrl() previewImage!: string;

  @IsArray() @ArrayMinSize(6) @ArrayMaxSize(6)
  @IsUrl({}, {each: true}) images!: [string, string, string, string, string, string];

  @IsBoolean() isPremium!: boolean;
  @IsEnum(HousingType) type!: HousingType;
  @IsInt() @Min(1) @Max(8) bedrooms!: number;
  @IsInt() @Min(1) @Max(10) maxAdults!: number;
  @IsInt() @Min(100) @Max(100000) price!: number;
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsEnum(GoodsType, {each: true}) goods!: GoodsType[];
  @IsObject() @ValidateNested() @Type(() => LocationDto) location!: LocationDto;
}
