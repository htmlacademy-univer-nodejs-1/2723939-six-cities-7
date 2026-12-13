import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {rm} from 'node:fs/promises';
import {basename, join} from 'node:path';
import {test} from 'node:test';
import {createRestContainer} from '../dist/rest/rest.container.js';
import {Component} from '../dist/shared/types/component.enum.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVfUAAAAASUVORK5CYII=', 'base64');

async function fixture(t, setup = () => {}) {
  const container = createRestContainer();
  const errors = [];
  container.rebind(Component.Logger).toConstantValue({
    info: () => {}, warn: () => {}, error: (message, error) => errors.push({message, error})
  });
  const name = `six_cities_test_${randomUUID().replaceAll('-', '')}`;
  const address = new URL(process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017');
  address.pathname = `/${name}`;
  const database = container.get(Component.DatabaseClient);
  container.rebind(Component.DatabaseClient).toConstantValue({
    connect: () => database.connect(address.href),
    disconnect: () => database.disconnect()
  });
  const config = {PORT: 0, DB_HOST: '127.0.0.1', DB_PORT: 27017, DB_NAME: name, UPLOAD_DIRECTORY: 'uploads'};
  container.rebind(Component.Config).toConstantValue({get: (key) => config[key]});
  setup(container);
  const application = container.get(Component.Application);
  const connection = container.get(Component.Connection);
  t.after(async () => {
    try {
      if (connection.readyState === 1 && connection.name === name) {
        await connection.dropDatabase();
      }
    } finally {
      await application.stop();
    }
  });
  const server = await application.init();
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {call: (path, options) => fetch(origin + path, options), container, errors};
}

function authorization(token) {
  return {Authorization: `Bearer ${token}`};
}

function json(method, body, token) {
  return {
    method,
    headers: {'Content-Type': 'application/json', ...(token && authorization(token))},
    body: JSON.stringify(body)
  };
}

function register(call, email, {token, avatar} = {}) {
  const body = new FormData();
  for (const [key, value] of Object.entries({name: 'Alice', email, password: 'secret123', type: 'regular'})) {
    body.set(key, value);
  }
  if (avatar) {
    body.set('avatar', new Blob([png], {type: 'image/png'}), 'avatar.png');
  }
  return call('/users', {method: 'POST', body, headers: token && authorization(token)});
}

async function expectJson(response, status) {
  assert.equal(response.status, status);
  assert.match(response.headers.get('content-type') ?? '', /application\/json/);
  return response.json();
}

async function login(call, email, password = 'secret123') {
  return expectJson(await call('/auth/login', json('POST', {email, password})), 200);
}

function assertPublicUser(user) {
  assert.deepEqual(Object.keys(user).sort(), ['avatar', 'email', 'id', 'name', 'type']);
  assert.equal(new URL(user.avatar).protocol, 'http:');
}

test('registration and sessions follow the OpenAPI contract', async (t) => {
  const {call, container} = await fixture(t);
  const user = await expectJson(await register(call, 'ALICE@example.com'), 201);
  assertPublicUser(user);
  assert.equal(user.email, 'alice@example.com');
  assert.equal((await fetch(user.avatar)).status, 200);
  const uploaded = await expectJson(await register(call, 'image@example.com', {avatar: true}), 201);
  t.after(() => rm(join('uploads', 'avatars', basename(new URL(uploaded.avatar).pathname)), {force: true}));
  const image = await fetch(uploaded.avatar);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  await expectJson(await register(call, 'alice@example.com'), 409);
  await expectJson(await call('/users', json('POST', {})), 415);
  await expectJson(await call('/users', {
    method: 'POST', headers: {'Content-Type': 'multipart/form-data'}, body: 'missing boundary'
  }), 400);
  const badPassword = await expectJson(await call('/auth/login', json('POST', {
    email: user.email, password: 'wrong1'
  })), 401);
  assert.deepEqual(await expectJson(await call('/auth/login', json('POST', {
    email: 'missing@example.com', password: 'wrong1'
  })), 401), badPassword);
  const {token, tokenType, user: loggedIn} = await login(call, user.email);
  const second = await login(call, user.email);
  assert.equal(tokenType, 'Bearer');
  assert.deepEqual(loggedIn, user);
  assert.deepEqual(await expectJson(await call('/auth/status', {headers: authorization(token)}), 200), user);
  await expectJson(await register(call, 'new@example.com', {token}), 403);
  const sessionModel = container.get(Component.SessionModel);
  const stored = await sessionModel.find({});
  assert.equal(stored.length, 2);
  assert.ok(stored.every((session) => /^[a-f0-9]{64}$/.test(session.tokenHash) && session.tokenHash !== token));
  const logout = await call('/auth/logout', {method: 'DELETE', headers: authorization(token)});
  assert.equal(logout.status, 204);
  assert.equal(await logout.text(), '');
  assert.equal(await sessionModel.countDocuments(), 1);
  await expectJson(await call('/auth/status', {headers: authorization(token)}), 401);
  await expectJson(await call('/auth/logout', {method: 'DELETE', headers: authorization(token)}), 401);
  assert.deepEqual(await expectJson(await call('/auth/status', {headers: authorization(second.token)}), 200), user);
  await sessionModel.updateMany({}, {$set: {expiresAt: new Date(0)}});
  await expectJson(await call('/auth/status', {headers: authorization(second.token)}), 401);
});

function offerData() {
  return {
    title: 'Beautiful apartment in Paris',
    description: 'A beautiful apartment located in the center of Paris.',
    publicationDate: '2026-10-01T12:00:00.000Z',
    city: 'Paris',
    previewImage: 'https://example.com/preview.jpg',
    images: Array.from({length: 6}, (_, index) => `https://example.com/${index}.jpg`),
    isPremium: true, type: 'apartment', bedrooms: 2, maxAdults: 3, price: 350,
    goods: ['Breakfast'], location: {latitude: 48.856, longitude: 2.35}
  };
}

test('offer routes map DTOs and use the authenticated owner', async (t) => {
  const {call} = await fixture(t);
  const author = await expectJson(await register(call, 'author@example.com'), 201);
  await expectJson(await register(call, 'visitor@example.com'), 201);
  const authorLogin = await login(call, author.email);
  const visitor = await login(call, 'visitor@example.com');
  const authorHeaders = authorization(authorLogin.token);
  const visitorHeaders = authorization(visitor.token);
  await expectJson(await call('/offers', json('POST', offerData())), 401);
  await expectJson(await call('/offers', {...json('POST', offerData()),
    headers: {'Content-Type': 'application/json', 'X-User-Id': author.id}}), 401);
  const created = await expectJson(await call('/offers', {
    ...json('POST', offerData()), headers: {...authorHeaders, 'Content-Type': 'application/json'}
  }), 201);
  assert.deepEqual(created.author, author);
  assert.deepEqual(created.city, {name: 'Paris', latitude: 48.85661, longitude: 2.351499});
  assert.equal(created.publicationDate, offerData().publicationDate);
  assert.equal(created.rating, 0);
  assert.equal(created.createdAt, undefined);
  const path = `/offers/${created.id}`;
  const list = await expectJson(await call('/offers?limit=1'), 200);
  assert.deepEqual(Object.keys(list[0]).sort(), [
    'city', 'commentsCount', 'id', 'isFavorite', 'isPremium', 'previewImage', 'price', 'publicationDate', 'rating', 'title', 'type'
  ]);
  assert.deepEqual(await expectJson(await call('/offers/premium?city=Paris'), 200), list);
  assert.deepEqual(await expectJson(await call(path), 200), created);
  await expectJson(await call(path, {...json('PATCH', {price: 500}),
    headers: {...visitorHeaders, 'Content-Type': 'application/json'}}), 403);
  await expectJson(await call(path, {method: 'DELETE', headers: visitorHeaders}), 403);
  const updated = await expectJson(await call(path, {...json('PATCH', {city: 'Hamburg', price: 500}),
    headers: {...authorHeaders, 'Content-Type': 'application/json'}}), 200);
  assert.equal(updated.city.name, 'Hamburg');
  assert.equal(updated.title, created.title);
  assert.equal(updated.price, 500);
  await checkFavorites(call, path, created.id, visitor.token);
  const anonymousList = await expectJson(await call('/offers'), 200);
  assert.ok(anonymousList.every((offer) => offer.isFavorite === false));
  await expectJson(await call('/favorites', {headers: {'X-User-Id': visitor.user.id}}), 401);
  const commentPath = `${path}/comments`;
  await expectJson(await call(commentPath, json('POST', {text: 'Nice place', rating: 5})), 401);
  const commentHeaders = {...visitorHeaders, 'Content-Type': 'application/json'};
  await expectJson(await call(commentPath, {...json('POST', {text: 'Nice place', rating: 5}),
    headers: commentHeaders}), 201);
  const comments = await expectJson(await call(commentPath), 200);
  assert.equal(comments.length, 1);
  assert.equal(comments[0].author.id, visitor.user.id);
  assert.equal((await expectJson(await call(path), 200)).rating, 5);
  await expectJson(await call(commentPath, {...json('POST', {text: 'bad', rating: 8}),
    headers: commentHeaders}), 400);
  await expectJson(await call('/offers/invalid/comments'), 400);
  const removed = await call(path, {method: 'DELETE', headers: authorHeaders});
  assert.equal(removed.status, 204);
  assert.equal(await removed.text(), '');
  await expectJson(await call(path), 404);
  await expectJson(await call('/offers/invalid'), 400);
  await expectJson(await call('/offers?limit=0'), 400);
  await expectJson(await call('/offers', {headers: authorization('invalid')}), 401);
  await expectJson(await call(`${path}/comments`), 404);
});

async function checkFavorites(call, offerPath, id, token) {
  const headers = authorization(token);
  const path = `/favorites/${id}`;
  await expectJson(await call('/favorites'), 401);
  const favorite = await expectJson(await call(path, {method: 'PUT', headers}), 200);
  assert.equal(favorite.isFavorite, true);
  assert.equal(favorite.author, undefined);
  assert.deepEqual(await expectJson(await call(path, {method: 'PUT', headers}), 200), favorite);
  assert.deepEqual(await expectJson(await call('/favorites', {headers}), 200), [favorite]);
  assert.equal((await expectJson(await call(offerPath, {headers}), 200)).isFavorite, true);
  assert.equal((await expectJson(await call(offerPath), 200)).isFavorite, false);
  assert.equal((await expectJson(await call('/offers', {headers}), 200))[0].isFavorite, true);
  assert.equal((await expectJson(await call('/offers'), 200))[0].isFavorite, false);
  assert.equal((await call(path, {method: 'DELETE', headers})).status, 204);
  assert.equal((await call(path, {method: 'DELETE', headers})).status, 204);
  assert.deepEqual(await expectJson(await call('/favorites', {headers}), 200), []);
}

test('malformed JSON and rejected async handlers reach the exception filter', async (t) => {
  const internal = new Error('An internal database error');
  const {call, errors} = await fixture(t, (container) => {
    container.rebind(Component.OfferService).toConstantValue({find: async () => { throw internal; }});
  });
  const malformed = await call('/auth/login', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{"email":'
  });
  assert.deepEqual(await expectJson(malformed, 400), {message: 'Invalid JSON.'});
  assert.deepEqual(await expectJson(await call('/offers'), 500), {message: 'Internal server error.'});
  assert.strictEqual(errors[0].error, internal);
});

test('avatar upload updates the user and serves the saved file', async (t) => {
  const {call} = await fixture(t);
  const user = await expectJson(await register(call, 'avatar-test@example.com'), 201);
  const {token} = await login(call, user.email);
  const body = new FormData();
  body.set('avatar', new Blob([png], {type: 'image/png'}), 'avatar.png');
  const result = await expectJson(await call('/users/avatar', {method: 'POST', body, headers: authorization(token)}), 200);
  t.after(() => rm(join('uploads', 'avatars', basename(new URL(result.avatar).pathname)), {force: true}));
  assert.equal(result.id, user.id);
  const image = await fetch(result.avatar);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  assert.equal((await call('/users/avatar', {method: 'POST'})).status, 401);
});
