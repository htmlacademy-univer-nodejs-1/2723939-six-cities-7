import {PipelineStage} from 'mongoose';

export function addRatingPipeline(rating: number): PipelineStage[] {
  return [
    {$set: {
      ratingSum: {$add: [{$ifNull: ['$ratingSum', 0]}, rating]},
      commentsCount: {$add: [{$ifNull: ['$commentsCount', 0]}, 1]}
    }},
    {$set: {
      rating: {$divide: [{$floor: {$add: [
        {$multiply: [{$divide: ['$ratingSum', '$commentsCount']}, 10]}, 0.5
      ]}}, 10]}
    }}
  ];
}
