import {UserView} from '../user/user-view.type.js';

export type CommentView = {
  id: string;
  text: string;
  rating: number;
  publicationDate: Date;
  author: UserView;
};
