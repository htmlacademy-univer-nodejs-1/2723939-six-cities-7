import assert from 'node:assert/strict';
import {randomUUID, scryptSync} from 'node:crypto';
import {readFile, rm, mkdtemp, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {parseOffer} from '../dist/shared/offer-parser.js';
import {join} from 'node:path';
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
  const address = new URL(process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/?directConnection=true');
  address.pathname = `/${name}`;
  const database = container.get(Component.DatabaseClient);
  container.rebind(Component.DatabaseClient).toConstantValue({
    connect: () => database.connect(address.href),
    disconnect: () => database.disconnect()
  });
  const directory = await mkdtemp(join(tmpdir(), 'six-cities-avatars-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const config = {PORT: 0, DB_HOST: '127.0.0.1', DB_PORT: 27017, DB_NAME: name, UPLOAD_DIRECTORY: directory};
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
  config.PUBLIC_URL = origin;
  return {config, call: (path, options) => fetch(origin + path, options), container, errors};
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
    body.set('avatar', avatar === true ? new Blob([png], {type: 'image/png'}) : avatar, avatar.name ?? 'avatar.png');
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

test('all local images referenced by the import sample are served', async (t) => {
  const {call} = await fixture(t);
  const sample = await readFile(new URL('../mocks/test-data.tsv', import.meta.url), 'utf8');
  const offers = sample.trim().split(/\r?\n/).slice(1).map(parseOffer);
  const images = new Set(offers.flatMap(({previewImage, images, author}) => [previewImage, ...images, author.avatar]));
  for (const image of images) {
    const response = await call(`/static/${image}`);
    assert.equal(response.status, 200, image);
    assert.match(response.headers.get('content-type'), /^image\//);
    await response.arrayBuffer();
  }
});

test('CORS handles preflight before authentication and covers public and error responses', async (t) => {
  const {call} = await fixture(t);
  const origin = 'https://client.example';
  const preflight = await call('/offers/invalid', {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'PATCH',
      'Access-Control-Request-Headers': 'authorization,content-type'
    }
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-methods'), /PATCH/);
  assert.match(preflight.headers.get('access-control-allow-headers'), /authorization/i);
  for (const [path, status] of [['/offers', 200], ['/favorites', 401], ['/unknown', 404]]) {
    const response = await call(path, {headers: {Origin: origin}});
    assert.equal(response.status, status);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
  }
});

test('protected routes require an active session before validating parameters or body', async (t) => {
  const {call} = await fixture(t);
  const routes = [
    ['GET', '/auth/status'], ['DELETE', '/auth/logout'], ['POST', '/users/avatar'],
    ['POST', '/offers'], ['PATCH', '/offers/invalid'], ['DELETE', '/offers/invalid'],
    ['POST', '/offers/invalid/comments'], ['GET', '/favorites'],
    ['PUT', '/favorites/invalid'], ['DELETE', '/favorites/invalid']
  ];
  for (const [method, path] of routes) {
    for (const headers of [{}, authorization('invalid')]) {
      await expectJson(await call(path, {method, headers}), 401);
    }
  }
});

test('registration and sessions follow the OpenAPI contract', async (t) => {
  const {call, container} = await fixture(t);
  const user = await expectJson(await register(call, 'ALICE@example.com'), 201);
  assertPublicUser(user);
  assert.equal(user.email, 'alice@example.com');
  assert.equal((await fetch(user.avatar)).status, 200);
  const uploaded = await expectJson(await register(call, 'image@example.com', {avatar: true}), 201);
  const image = await fetch(uploaded.avatar);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()).subarray(0, 8), png.subarray(0, 8));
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

test('invalid offers and partial updates never change stored data', async (t) => {
  const {call} = await fixture(t);
  const user = await expectJson(await register(call, 'validation@example.com'), 201);
  const {token} = await login(call, user.email);
  const data = offerData();
  for (const changes of [
    {title: 'Short'}, {description: ' '.repeat(20)}, {city: 'London'}, {images: data.images.slice(1)},
    {publicationDate: '2026-02-30'}, {publicationDate: '2026-02-30T12:00:00Z'},
    {publicationDate: '2025-01-01'}, {publicationDate: '2025-01-01T12:00:00'},
    {images: [...data.images, data.previewImage]}, {goods: ['Unknown']}, {previewImage: 'invalid'}, {goods: []}, {goods: ['Fridge', 'Fridge']},
    {bedrooms: 0}, {maxAdults: 11}, {price: 99}, {price: 100001}, {location: {latitude: 91, longitude: 0}},
    {isFavorite: true}, {authorId: user.id}, {commentsCount: 4}, {rating: 4}
  ]) {
    await expectJson(await call('/offers', json('POST', {...data, ...changes}, token)), 400);
  }
  assert.deepEqual(await expectJson(await call('/offers'), 200), []);
  const created = await expectJson(await call('/offers', json('POST', data, token)), 201);
  const path = `/offers/${created.id}`;
  for (const changes of [{}, {publicationDate: '2025-01-01'}, {publicationDate: '2025-01-01T12:00:00'}, {price: 0}, {location: {latitude: 10}}, {rating: 5}, {goods: []}]) {
    await expectJson(await call(path, json('PATCH', changes, token)), 400);
  }
  assert.deepEqual(await expectJson(await call(path), 200), created);
  const updated = await expectJson(await call(path, json('PATCH', {publicationDate: '2026-10-01T15:00:00+03:00'}, token)), 200);
  assert.equal(updated.publicationDate, created.publicationDate);
  for (const limit of ['1.5', '0x10', '1e2', '-1', '0', '1&limit=2']) {
    await expectJson(await call(`/offers?limit=${limit}`), 400);
  }
});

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
  assert.equal(created.rating, 1);
  assert.equal(created.createdAt, undefined);
  const path = `/offers/${created.id}`;
  const list = await expectJson(await call('/offers?limit=1'), 200);
  assert.deepEqual(Object.keys(list[0]).sort(), [
    'city', 'commentsCount', 'id', 'isFavorite', 'isPremium', 'location', 'previewImage', 'price', 'publicationDate', 'rating', 'title', 'type'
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
  const fake = new FormData();
  fake.set('avatar', new Blob(['not an image'], {type: 'image/png'}), 'avatar.png');
  await expectJson(await call('/users/avatar', {method: 'POST', body: fake, headers: authorization(token)}), 415);
  const body = new FormData();
  body.set('avatar', new Blob([png], {type: 'image/png'}), 'avatar.png');
  const result = await expectJson(await call('/users/avatar', {method: 'POST', body, headers: authorization(token)}), 200);
  assert.equal(result.id, user.id);
  const image = await fetch(result.avatar);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()).subarray(0, 8), png.subarray(0, 8));
  assert.equal((await call('/users/avatar', {method: 'POST'})).status, 401);
});

test('local image URLs use the configured public origin regardless of proxy headers', async (t) => {
  const {call, config} = await fixture(t);
  config.PUBLIC_URL = 'https://images.example.org';
  const user = await expectJson(await register(call, 'proxy@example.org'), 201);
  const response = await expectJson(await call('/auth/status', {
    headers: {...authorization((await login(call, user.email)).token), Host: 'other.example.org', 'X-Forwarded-Proto': 'http'}
  }), 200);
  assert.equal(response.avatar, 'https://images.example.org/static/avatar.svg');
});

test('damaged images are rejected before registration or replacement', async (t) => {
  const {call, config, container} = await fixture(t);
  const user = await expectJson(await register(call, 'images@example.com'), 201);
  const {token} = await login(call, user.email);
  const jpg = await readFile('markup/img/avatar-max.jpg');
  for (const [bytes, type, filename] of [
    [png.subarray(0, 8), 'image/png', 'avatar.png'],
    [jpg.subarray(0, 3), 'image/jpeg', 'avatar.jpg'],
    [jpg.subarray(0, Math.floor(jpg.length / 2)), 'image/jpeg', 'avatar.jpg'],
    [png.subarray(0, 40), 'image/png', 'avatar.png']
  ]) {
    const avatar = new File([bytes], filename, {type});
    await expectJson(await register(call, 'damaged@example.com', {avatar}), 415);
    const body = new FormData();
    body.set('avatar', avatar);
    await expectJson(await call('/users/avatar', {method: 'POST', body, headers: authorization(token)}), 415);
  }
  assert.equal(await container.get(Component.UserModel).countDocuments(), 1);
  assert.deepEqual(await readdir(config.UPLOAD_DIRECTORY), []);
  assert.equal((await expectJson(await call('/auth/status', {headers: authorization(token)}), 200)).avatar, user.avatar);
});

test('replacing avatars sequentially and concurrently leaves only the current upload', async (t) => {
  const {call, config} = await fixture(t);
  const jpg = await readFile('markup/img/avatar-max.jpg');
  const avatar = new File([jpg], 'avatar.jpg', {type: 'image/jpeg'});
  const user = await expectJson(await register(call, 'replace@example.com', {avatar}), 201);
  const {token} = await login(call, user.email);
  async function upload(file) {
    const body = new FormData();
    body.set('avatar', file);
    return expectJson(await call('/users/avatar', {method: 'POST', body, headers: authorization(token)}), 200);
  }
  const first = await upload(avatar);
  const second = await upload(new File([png], 'avatar.png', {type: 'image/png'}));
  const third = await upload(avatar);
  for (const previous of [user, first, second]) {
    assert.equal((await fetch(previous.avatar)).status, 404);
  }
  assert.equal((await fetch(third.avatar)).status, 200);
  await Promise.all([upload(avatar), upload(new File([png], 'avatar.png', {type: 'image/png'}))]);
  const current = await expectJson(await call('/auth/status', {headers: authorization(token)}), 200);
  assert.equal((await fetch(current.avatar)).status, 200);
  assert.deepEqual(await readdir(join(config.UPLOAD_DIRECTORY, 'avatars')), [current.avatar.split('/').pop()]);
  assert.equal((await call('/static/avatar.svg')).status, 200);
});

test('legacy scrypt hashes still authenticate without a global salt', async (t) => {
  const {container, call} = await fixture(t);
  const salt = randomUUID();
  const hash = scryptSync('secret123', salt, 64).toString('hex');
  const email = 'legacy@example.com';
  await container.get(Component.UserModel).create({
    name: 'Legacy', email, type: 'regular', password: `scrypt$${salt}$${hash}`
  });
  assert.equal((await login(call, email)).user.email, email);
});

test('REST matches TSV boundaries for Unicode names and titles', async (t) => {
  const {call} = await fixture(t);
  for (const size of [15, 16]) {
    const body = new FormData();
    const fields = {name: '😀'.repeat(size), email: `unicode${size}@example.com`, password: 'secret123', type: 'regular'};
    for (const [key, value] of Object.entries(fields)) {
      body.set(key, value);
    }
    await expectJson(await call('/users', {method: 'POST', body}), size === 15 ? 201 : 400);
  }
  const {token} = await login(call, 'unicode15@example.com');
  for (const size of [9, 10]) {
    await expectJson(await call('/offers', json('POST', {...offerData(), title: '😀'.repeat(size)}, token)),
      size === 9 ? 400 : 201);
  }
});
