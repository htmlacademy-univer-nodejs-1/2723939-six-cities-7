import {PipelineStage} from 'mongoose';
import {OFFER_LIMITS} from '../../offer-limits.js';

const ROUNDING_OFFSET = 0.5;
const RATING_SCALE = OFFER_LIMITS.rating.scale;

export function addRatingPipeline(rating: number): PipelineStage[] {
  return [
    {$set: {
      ratingSum: {$add: [{$ifNull: ['$ratingSum', 0]}, rating]},
      commentsCount: {$add: [{$ifNull: ['$commentsCount', 0]}, 1]}
    }},
    {$set: {
      rating: {$divide: [{$floor: {$add: [
        {$multiply: [{$divide: ['$ratingSum', '$commentsCount']}, RATING_SCALE]}, ROUNDING_OFFSET
      ]}}, RATING_SCALE]}
    }}
  ];
}
