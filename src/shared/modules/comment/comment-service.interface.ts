import {CommentView} from './comment-view.type.js';
import {CreateCommentDto} from './dto/create-comment.dto.js';

export interface CommentService {
  create(data: CreateCommentDto): Promise<CommentView>;
  findByOfferId(offerId: string): Promise<CommentView[]>;
  deleteByOfferId(offerId: string): Promise<void>;
}
