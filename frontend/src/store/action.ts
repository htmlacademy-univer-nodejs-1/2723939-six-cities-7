import type { History } from 'history';
import type { AxiosInstance, AxiosError } from 'axios';
import { createAsyncThunk } from '@reduxjs/toolkit';

import type { CityName, UserAuth, User, OfferSummary, Offer, Comment, CommentAuth, FavoriteAuth, UserRegister, NewOffer } from '../types/types';
import { ApiRoute, AppRoute, HttpCode } from '../const';
import { Token } from '../utils';

type Extra = {
  api: AxiosInstance;
  history: History;
}

type UserResponse = Omit<User, 'avatarUrl' | 'isPro'> & { avatar: string; type: 'regular' | 'pro' };
type CityResponse = Offer['location'] & { name: CityName };
type SummaryResponse = Omit<OfferSummary, 'city'> & { city: CityResponse };
type OfferResponse = Omit<Offer, 'host' | 'city'> & { author: UserResponse; city: CityResponse };
type CommentResponse = Omit<Comment, 'user' | 'date' | 'comment'> & {
  author: UserResponse;
  publicationDate: string;
  text: string;
};

const toCity = ({ name, latitude, longitude }: CityResponse) => ({ name, location: { latitude, longitude } });
const toUser = ({ name, email, avatar, type }: UserResponse): User => ({
  name, email, avatarUrl: avatar, isPro: type === 'pro',
});

async function loadOffers(api: AxiosInstance, path: string): Promise<OfferSummary[]> {
  const { data } = await api.get<SummaryResponse[]>(path);
  return data.map((offer) => ({ ...offer, city: toCity(offer.city) }));
}

function toComment({ id, text, publicationDate, author, rating }: CommentResponse): Comment {
  return { id, comment: text, date: publicationDate, user: toUser(author), rating };
}

async function loadComments(api: AxiosInstance, id: string): Promise<Comment[]> {
  const { data } = await api.get<CommentResponse[]>(`${ApiRoute.Offers}/${id}/comments`);
  return data.map(toComment);
}

export const Action = {
  FETCH_OFFERS: 'offers/fetch',
  FETCH_OFFER: 'offer/fetch',
  POST_OFFER: 'offer/post-offer',
  EDIT_OFFER: 'offer/edit-offer',
  DELETE_OFFER: 'offer/delete-offer',
  FETCH_FAVORITE_OFFERS: 'offers/fetch-favorite',
  FETCH_PREMIUM_OFFERS: 'offers/fetch-premium',
  FETCH_COMMENTS: 'offer/fetch-comments',
  POST_COMMENT: 'offer/post-comment',
  POST_FAVORITE: 'offer/post-favorite',
  LOGIN_USER: 'user/login',
  LOGOUT_USER: 'user/logout',
  FETCH_USER_STATUS: 'user/fetch-status',
  REGISTER_USER: 'user/register'
};

export const fetchOffers = createAsyncThunk<OfferSummary[], undefined, { extra: Extra }>(
  Action.FETCH_OFFERS,
  async (_, { extra }) => {
    const { api } = extra;
    return loadOffers(api, ApiRoute.Offers);
  });

export const fetchFavoriteOffers = createAsyncThunk<OfferSummary[], undefined, { extra: Extra }>(
  Action.FETCH_FAVORITE_OFFERS,
  async (_, { extra }) => {
    const { api } = extra;
    return loadOffers(api, ApiRoute.Favorite);
  });

export const fetchOffer = createAsyncThunk<Offer, Offer['id'], { extra: Extra }>(
  Action.FETCH_OFFER,
  async (id, { extra }) => {
    const { api, history } = extra;

    try {
      const { data } = await api.get<OfferResponse>(`${ApiRoute.Offers}/${id}`);
      return { ...data, host: toUser(data.author), city: toCity(data.city) };
    } catch (error) {
      const axiosError = error as AxiosError;

      if (axiosError.response?.status === HttpCode.NotFound || axiosError.response?.status === HttpCode.BadRequest) {
        history.push(AppRoute.NotFound);
      }

      throw error;
    }
  });

export const postOffer = createAsyncThunk<void, NewOffer, { extra: Extra }>(
  Action.POST_OFFER,
  async (newOffer, { extra }) => {
    const { api, history } = extra;
    const { data } = await api.post<OfferResponse>(ApiRoute.Offers, {
      ...newOffer,
      city: newOffer.city.name,
      publicationDate: new Date().toISOString(),
    });
    history.push(`${AppRoute.Property}/${data.id}`);
  });

export const editOffer = createAsyncThunk<void, Offer, { extra: Extra }>(
  Action.EDIT_OFFER,
  async (offer, { extra }) => {
    const { api, history } = extra;
    const { title, description, city, previewImage, images, isPremium, type, bedrooms, maxAdults, price, goods, location } = offer;
    const { data } = await api.patch<OfferResponse>(`${ApiRoute.Offers}/${offer.id}`, {
      title, description, city: city.name, previewImage, images, isPremium, type, bedrooms, maxAdults, price, goods, location,
    });
    history.push(`${AppRoute.Property}/${data.id}`);
  });

export const deleteOffer = createAsyncThunk<void, string, { extra: Extra }>(
  Action.DELETE_OFFER,
  async (id, { extra }) => {
    const { api, history } = extra;
    await api.delete(`${ApiRoute.Offers}/${id}`);
    history.push(AppRoute.Root);
  });

export const fetchPremiumOffers = createAsyncThunk<OfferSummary[], string, { extra: Extra }>(
  Action.FETCH_PREMIUM_OFFERS,
  async (cityName, { extra }) => {
    const { api } = extra;
    return loadOffers(api, `${ApiRoute.Premium}?city=${cityName}`);
  });

export const fetchComments = createAsyncThunk<Comment[], Offer['id'], { extra: Extra }>(
  Action.FETCH_COMMENTS,
  async (id, { extra }) => {
    const { api } = extra;
    return loadComments(api, id);
  });

export const fetchUserStatus = createAsyncThunk<UserAuth['email'], undefined, { extra: Extra }>(
  Action.FETCH_USER_STATUS,
  async (_, { extra, rejectWithValue }) => {
    const { api } = extra;

    if (!Token.get()) {
      return rejectWithValue(null);
    }
    try {
      const { data } = await api.get<UserResponse>(ApiRoute.Status);

      return data.email;
    } catch (error) {
      const axiosError = error as AxiosError;

      if (axiosError.response?.status === HttpCode.NoAuth) {
        Token.drop();
      }

      throw error;
    }
  });

export const loginUser = createAsyncThunk<UserAuth['email'], UserAuth, { extra: Extra }>(
  Action.LOGIN_USER,
  async ({ email, password }, { extra }) => {
    const { api, history } = extra;
    const { data } = await api.post<{ user: UserResponse; token: string }>(ApiRoute.Login, { email, password });
    Token.save(data.token);

    history.push(AppRoute.Root);

    return data.user.email;
  });

export const logoutUser = createAsyncThunk<void, undefined, { extra: Extra }>(
  Action.LOGOUT_USER,
  async (_, { extra }) => {
    const { api } = extra;
    await api.delete(ApiRoute.Logout);

    Token.drop();
  });

export const registerUser = createAsyncThunk<void, UserRegister, { extra: Extra }>(
  Action.REGISTER_USER,
  async ({ email, password, name, avatar, isPro }, { extra }) => {
    const { api, history } = extra;
    const fields = new FormData();
    fields.set('email', email);
    fields.set('name', name);
    fields.set('password', password);
    fields.set('type', isPro ? 'pro' : 'regular');
    if (avatar) {
      fields.set('avatar', avatar);
    }
    await api.post(ApiRoute.Register, fields);
    history.push(AppRoute.Login);
  });

export const postComment = createAsyncThunk<Comment, CommentAuth, { extra: Extra }>(
  Action.POST_COMMENT,
  async ({ id, comment, rating }, { extra }) => {
    const { api } = extra;
    const { data } = await api.post<CommentResponse>(`${ApiRoute.Offers}/${id}/comments`, { text: comment, rating });
    return toComment(data);
  });

export const postFavorite = createAsyncThunk<OfferSummary, FavoriteAuth, { extra: Extra }>(
  Action.POST_FAVORITE,
  async ({ id, status }, { extra }) => {
    const { api, history } = extra;

    try {
      const path = `${ApiRoute.Favorite}/${id}`;
      if (!status) {
        await api.delete(path);
      }
      const { data } = status
        ? await api.put<SummaryResponse>(path)
        : await api.get<SummaryResponse>(`${ApiRoute.Offers}/${id}`);
      return { ...data, city: toCity(data.city) };
    } catch (error) {
      const axiosError = error as AxiosError;

      if (axiosError.response?.status === HttpCode.NoAuth) {
        history.push(AppRoute.Login);
      }

      throw error;
    }
  });
