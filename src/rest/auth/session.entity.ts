import {Schema, Types} from 'mongoose';

export type SessionEntity = {
  tokenHash: string;
  userId: Types.ObjectId;
  expiresAt: Date;
};

export const SESSION_SCHEMA = new Schema<SessionEntity>({
  tokenHash: {type: String, required: true, unique: true},
  userId: {type: Schema.Types.ObjectId, ref: 'User', required: true},
  expiresAt: {type: Date, required: true}
}, {collection: 'sessions'});

SESSION_SCHEMA.index({expiresAt: 1}, {expireAfterSeconds: 0});
