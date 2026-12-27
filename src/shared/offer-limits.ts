export const URL_OPTIONS = {protocols: ['http', 'https'], 'require_protocol': true};

export const OFFER_LIMITS = {
  title: {min: 10, max: 100},
  description: {min: 20, max: 1024},
  images: 6,
  bedrooms: {min: 1, max: 8},
  maxAdults: {min: 1, max: 10},
  price: {min: 100, max: 100000},
  rating: {min: 1, max: 5, scale: 10},
  latitude: {min: -90, max: 90},
  longitude: {min: -180, max: 180}
} as const;

export const USER_LIMITS = {
  name: {min: 1, max: 15},
  password: {min: 6, max: 12}
} as const;

export const COMMENT_LIMITS = {
  text: {min: 5, max: 1024},
  rating: {min: 1, max: 5}
} as const;
