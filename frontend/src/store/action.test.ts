import MockAdapter from 'axios-mock-adapter';
import { createMemoryHistory } from 'history';
import { configureStore } from '@reduxjs/toolkit';
import { createAPI } from '../api';
import { Token } from '../utils';
import { rootReducer } from './root-reducer';
import {
  registerUser, loginUser, fetchUserStatus, logoutUser,
  fetchOffers, postOffer, fetchOffer, postComment, fetchComments, postFavorite,
} from './action';

const api = createAPI();
const mock = new MockAdapter(api);
const history = createMemoryHistory();
const store = configureStore({
  reducer: rootReducer,
  middleware: (defaults) => defaults({ thunk: { extraArgument: { api, history } } }),
});

const credentials = { email: 'alice@example.org', password: 'secret123' };
const author = { name: 'Alice', email: credentials.email, type: 'pro', avatar: '/avatar.jpg' };
const city = { name: 'Paris', latitude: 48.85661, longitude: 2.351499 };
const summary = {
  location: { latitude: 48.85, longitude: 2.35 },
  id: 'abc', title: 'Lovely Paris studio', price: 200, type: 'room', city,
  publicationDate: '2026-01-01T00:00:00Z', previewImage: 'https://example.org/preview.jpg',
  isPremium: false, isFavorite: false, rating: 1, commentsCount: 0,
};
const details = {
  ...summary, author, description: 'A quiet room in the city centre',
  images: Array.from({ length: 6 }, (_, i) => `https://example.org/${i}.jpg`),
  bedrooms: 1, maxAdults: 2, goods: ['Fridge'],
};

afterEach(() => {
  mock.reset();
  Token.drop();
});

test.each([true, false])('registration sends multipart data with pro=%s', async (isPro) => {
  const avatar = isPro ? new File(['image'], 'avatar.png', { type: 'image/png' }) : undefined;
  mock.onPost('/users').reply(201, author);
  await store.dispatch(registerUser({ ...credentials, name: 'Alice', isPro, avatar })).unwrap();
  const form = mock.history.post[0].data as FormData;
  expect(form.get('type')).toBe(isPro ? 'pro' : 'regular');
  expect(form.get('avatar')).toEqual(avatar ?? null);
  expect(form.get('password')).toBe(credentials.password);
  expect(history.location.pathname).toBe('/login');
});

test('login, session restoration and logout use a Bearer token', async () => {
  mock.onPost('/auth/login').reply(200, { user: author, token: 'session' });
  mock.onGet('/auth/status').reply(200, author);
  mock.onDelete('/auth/logout').reply(204);
  await store.dispatch(loginUser(credentials)).unwrap();
  await store.dispatch(fetchUserStatus()).unwrap();
  expect(mock.history.get[0].headers?.Authorization).toBe('Bearer session');
  expect(store.getState().USER_PROCESS.user).toBe(author.email);
  await store.dispatch(logoutUser()).unwrap();
  expect(Token.get()).toBe('');
});

test('expired token is removed and access is revoked', async () => {
  Token.save('expired');
  mock.onGet('/auth/status').reply(401, { message: 'Expired' });
  await store.dispatch(fetchUserStatus());
  expect(Token.get()).toBe('');
  expect(store.getState().USER_PROCESS.authorizationStatus).toBe('NO_AUTH');
});

test('list, creation and detail use the respective offer formats', async () => {
  mock.onGet('/offers').reply(200, [summary]);
  mock.onPost('/offers').reply(201, details);
  mock.onGet('/offers/abc').reply(200, details);
  const [card] = await store.dispatch(fetchOffers()).unwrap();
  expect(card.city.location.latitude).toBe(city.latitude);
  const { title, description, images, previewImage, isPremium, bedrooms, maxAdults, price, goods, location } = details;
  await store.dispatch(postOffer({
    title, description, images, previewImage, isPremium, bedrooms, maxAdults, price, goods, location,
    city: card.city, type: 'room',
  })).unwrap();
  const body = JSON.parse(mock.history.post[0].data);
  expect(body.city).toBe('Paris');
  expect(body.images).toHaveLength(6);
  expect(Date.parse(body.publicationDate)).toBeGreaterThan(0);
  expect(history.location.pathname).toBe('/offer/abc');
  const offer = await store.dispatch(fetchOffer('abc')).unwrap();
  expect(offer.host).toMatchObject({ avatarUrl: author.avatar, isPro: true });
  expect(offer.location).toEqual(location);
});

test('posting one comment updates the list from the response without a second request', async () => {
  const comment = { id: 'review', author, text: 'Great place', rating: 5, publicationDate: summary.publicationDate };
  mock.onPost('/offers/abc/comments').reply(201, comment);
  await store.dispatch(postComment({ id: 'abc', comment: comment.text, rating: 5 })).unwrap();
  expect(JSON.parse(mock.history.post[0].data)).toEqual({ text: comment.text, rating: 5 });
  expect(mock.history.get).toHaveLength(0);
  expect(store.getState().SITE_DATA.comments[0]).toMatchObject({
    comment: comment.text, date: comment.publicationDate, user: { name: author.name },
  });
});

test('a new review keeps only the latest 50 reviews', async () => {
  const review = { id: 'new', author, text: 'Great place', rating: 5, publicationDate: summary.publicationDate };
  mock.onGet('/offers/abc/comments').reply(200, Array.from({ length: 50 }, (_, i) => ({ ...review, id: String(i) })));
  mock.onPost('/offers/abc/comments').reply(201, review);
  await store.dispatch(fetchComments('abc')).unwrap();
  await store.dispatch(postComment({ id: 'abc', comment: review.text, rating: 5 })).unwrap();
  const comments = store.getState().SITE_DATA.comments;
  expect(comments).toHaveLength(50);
  expect(comments[0].id).toBe('new');
  expect(comments[49].id).toBe('48');
});

test('adding and removing a favorite preserves the open offer details', async () => {
  mock.onGet('/offers/abc').reply(200, details);
  mock.onPut('/favorites/abc').reply(200, { ...summary, isFavorite: true });
  mock.onDelete('/favorites/abc').reply(204);
  await store.dispatch(fetchOffer('abc')).unwrap();
  await store.dispatch(postFavorite({ id: 'abc', status: 1 })).unwrap();
  expect(store.getState().SITE_DATA.favoriteOffers).toHaveLength(1);
  expect(store.getState().SITE_DATA.offer).toMatchObject({ description: details.description, isFavorite: true });
  await store.dispatch(postFavorite({ id: 'abc', status: 0 })).unwrap();
  expect(store.getState().SITE_DATA.favoriteOffers).toEqual([]);
  expect(store.getState().SITE_DATA.offer).toMatchObject({ description: details.description, isFavorite: false });
});
