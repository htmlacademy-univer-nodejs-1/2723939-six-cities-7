import {HydratedDocument, Schema, Types} from 'mongoose';
import {Comment} from '../../../types/comment.type.js';

export type CommentEntity = Omit<Comment, 'authorId' | 'offerId'> & {
  authorId: Types.ObjectId;
  offerId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export type CommentDocument = HydratedDocument<CommentEntity>;

export const COMMENT_SCHEMA = new Schema<CommentEntity>({
  text: {type: String, required: true},
  rating: {type: Number, required: true},
  publicationDate: {type: Date, default: Date.now},
  authorId: {type: Schema.Types.ObjectId, ref: 'User', required: true},
  offerId: {type: Schema.Types.ObjectId, ref: 'Offer', required: true}
}, {collection: 'comments', timestamps: true});

COMMENT_SCHEMA.index({offerId: 1, publicationDate: -1, _id: -1});
