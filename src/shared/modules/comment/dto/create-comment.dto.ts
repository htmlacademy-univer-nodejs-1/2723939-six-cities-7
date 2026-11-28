import {Comment} from '../../../../types/comment.type.js';

export type CreateCommentDto = Omit<Comment, 'publicationDate'>;
