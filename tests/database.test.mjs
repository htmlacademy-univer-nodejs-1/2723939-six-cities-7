import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomUUID, scryptSync, timingSafeEqual} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {test} from 'node:test';
import {createCliContainer} from '../dist/cli/cli.container.js';
import {Component} from '../dist/shared/types/component.enum.js';
import {parseOffer} from '../dist/shared/offer-parser.js';
import {DefaultCommentService} from '../dist/shared/modules/comment/default-comment.service.js';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../dist/main.cli.js', import.meta.url));
const sample = fileURLToPath(new URL('../mocks/test-data.tsv', import.meta.url));
const sampleOffer = parseOffer((await readFile(sample, 'utf8')).split(/\r?\n/)[1]);
const missingId = '000000000000000000000001';

function offerData(authorId, overrides = {}) {
  const {author, rating, commentsCount, isFavorite, ...data} = sampleOffer;
  return {...data, authorId, ...overrides};
}

function createUser(container, name = 'Alice') {
  return container.get(Component.UserService).create({
    name, email: `${name.toLowerCase()}@example.com`, password: 'secret123', type: 'regular'
  });
}

function assertPublicUser(user) {
  assert.ok(user.id);
  for (const field of ['password', 'favoriteOfferIds', '__v', '_id']) {
    assert.equal(user[field], undefined, `Unexpected public field: ${field}`);
  }
}

async function fixture(t) {
  const name = `six_cities_test_${randomUUID().replaceAll('-', '')}`;
  const address = new URL(process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017');
  address.pathname = `/${name}`;
  const uri = address.href;
  const container = createCliContainer();
  container.rebind(Component.Logger).toConstantValue({info: () => {}, error: () => {}});
  const database = container.get(Component.DatabaseClient);
  const connection = container.get(Component.Connection);
  t.after(async () => {
    try {
      if (connection.readyState === 1 && connection.name === name && name.startsWith('six_cities_test_')) {
        await connection.dropDatabase();
      }
    } finally {
      await database.disconnect();
    }
  });
  await database.connect(uri);
  return {container, connection, uri};
}

test('user service creates hashed passwords, enforces unique email and finds users', async (t) => {
  const {container} = await fixture(t);
  const users = container.get(Component.UserService);
  const model = container.get(Component.UserModel);
  const user = await users.create({name: 'Alice', email: 'ALICE@example.com', password: 'secret123', type: 'regular'});
  assert.ok(user.createdAt instanceof Date);
  assert.ok(user.updatedAt instanceof Date);
  assert.equal(user.avatar, 'avatar.svg');
  assertPublicUser(user);
  assert.equal((await users.findByEmail('ALICE@EXAMPLE.COM')).id, user.id);
  assert.equal((await users.findById(user.id)).email, 'alice@example.com');
  assert.equal((await users.findById(user.id)).password, undefined);
  const stored = await model.findById(user.id).select('+password');
  const [algorithm, salt, hash] = stored.password.split('$');
  assert.equal(algorithm, 'scrypt');
  assert.ok(timingSafeEqual(scryptSync('secret123', salt, 64), Buffer.from(hash, 'hex')));
  await assert.rejects(users.create({name: 'Another', email: 'alice@example.com', password: 'secret456', type: 'pro'}), {code: 11000});
  assert.equal(await users.findById('invalid'), null);
  assert.equal(await users.findByEmail('missing@example.com'), null);
});

test('CLI persists offers and their authors in separate collections and reuses existing users', async (t) => {
  const {container, connection, uri} = await fixture(t);
  const result = await exec(process.execPath, [cli, '--import', sample, uri]);
  assert.match(result.stdout, /Connecting to MongoDB/);
  assert.match(result.stdout, /MongoDB connection established/);
  assert.match(result.stdout, /Сохранено предложений: 2/);
  assert.match(result.stdout, /MongoDB connection closed/);
  assert.ok(!result.stdout.includes('"title":'));
  const users = container.get(Component.UserModel);
  const offers = container.get(Component.OfferModel);
  assert.equal(await users.countDocuments(), 2);
  assert.equal(await offers.countDocuments(), 2);
  const saved = await offers.findOne().populate('authorId');
  assert.ok(saved.createdAt instanceof Date && saved.updatedAt instanceof Date);
  assert.equal(saved.commentsCount, 0);
  assert.equal(saved.images.length, 6);
  assert.ok(saved.authorId.email);
  assert.equal(saved.authorId.password, undefined);
  assert.equal((await container.get(Component.OfferService).findById(saved.id)).title, saved.title);
  assert.equal(await container.get(Component.OfferService).findById('invalid'), null);
  const collections = (await connection.db.listCollections().toArray()).map(({name}) => name);
  assert.ok(collections.includes('offers') && collections.includes('users'));
  assert.ok(collections.every((name) => ['offers', 'users', 'comments'].includes(name)));
  assert.equal(saved.rating, 0);
  await exec(process.execPath, [cli, '--import', sample, uri]);
  assert.equal(await users.countDocuments(), 2);
  assert.equal(await offers.countDocuments(), 4);
});

test('offer writes ignore derived fields and permit updates only by the author', async (t) => {
  const {container} = await fixture(t);
  const owner = await createUser(container);
  const stranger = await createUser(container, 'Bob');
  const offers = container.get(Component.OfferService);
  const created = await offers.create(offerData(owner.id, {
    rating: 5, ratingSum: 100, commentsCount: 20, isFavorite: true
  }));
  assert.equal(created.rating, 0);
  assert.equal(created.commentsCount, 0);
  assert.equal(created.isFavorite, false);
  assert.equal(created.author.id, owner.id);
  assertPublicUser(created.author);
  assert.equal(created.ratingSum, undefined);
  const updated = await offers.update(created.id, owner.id, {
    title: 'An updated apartment title', authorId: stranger.id,
    rating: 5, commentsCount: 99, isFavorite: true
  });
  assert.equal(updated.title, 'An updated apartment title');
  assert.equal(updated.author.id, owner.id);
  assert.equal(updated.rating, 0);
  assert.equal(updated.commentsCount, 0);
  assert.equal(updated.isFavorite, false);
  await assert.rejects(offers.update(created.id, stranger.id, {price: 777}), {code: 'FORBIDDEN'});
  await assert.rejects(offers.delete(created.id, stranger.id), {code: 'FORBIDDEN'});
  assert.equal((await offers.findById(created.id)).price, created.price);
});

test('offer lists use their limits, publication order and public summaries', async (t) => {
  const {container} = await fixture(t);
  const owner = await createUser(container);
  const offers = container.get(Component.OfferService);
  const model = container.get(Component.OfferModel);
  await model.insertMany(Array.from({length: 65}, (_, index) => offerData(owner.id, {
    title: `Apartment number ${index}`,
    publicationDate: new Date(Date.UTC(2024, 0, index + 1)),
    city: {name: 'Paris', latitude: 48.85661, longitude: 2.351499},
    isPremium: true
  })));
  await model.create(offerData(owner.id, {
    title: 'A newer premium apartment in Hamburg',
    publicationDate: new Date('2025-01-01'),
    city: {name: 'Hamburg', latitude: 53.550341, longitude: 10.000654},
    isPremium: true
  }));
  const defaults = await offers.find();
  assert.equal(defaults.length, 60);
  assert.equal((await offers.find(100)).length, 66);
  assert.equal(defaults[0].title, 'A newer premium apartment in Hamburg');
  assert.equal(defaults[1].title, 'Apartment number 64');
  for (const field of ['description', 'images', 'author', 'authorId', 'location', 'ratingSum']) {
    assert.equal(defaults[0][field], undefined, `Unexpected summary field: ${field}`);
  }
  assert.equal(defaults[0].isFavorite, false);
  assert.equal(defaults[0].commentsCount, 0);
  const premium = await offers.findPremiumByCity('Paris');
  assert.deepEqual(premium.map(({title}) => title), [
    'Apartment number 64', 'Apartment number 63', 'Apartment number 62'
  ]);
  assert.equal((await offers.findPremiumByCity('Brussels')).length, 0);
  assert.equal((await offers.findById(defaults[0].id)).images.length, 6);
});

test('favorites belong to individual users, are idempotent and have no default list limit', async (t) => {
  const {container} = await fixture(t);
  const alice = await createUser(container);
  const bob = await createUser(container, 'Bob');
  const users = container.get(Component.UserService);
  const offers = container.get(Component.OfferService);
  const saved = await container.get(Component.OfferModel).insertMany(
    Array.from({length: 65}, (_, index) => offerData(alice.id, {
      publicationDate: new Date(Date.UTC(2024, 0, index + 1))
    }))
  );
  await Promise.all(saved.map(({id}) => users.addFavorite(alice.id, {offerId: id})));
  await users.addFavorite(alice.id, {offerId: saved[0].id});
  assert.equal((await users.getFavoriteOfferIds(alice.id)).length, 65);
  const favorites = await offers.findFavorites(alice.id);
  assert.equal(favorites.length, 65);
  assert.equal(favorites[0].id, saved[64].id);
  assert.ok(favorites.every(({isFavorite}) => isFavorite));
  assert.deepEqual(await offers.findFavorites(bob.id), []);
  assert.equal((await offers.findById(saved[0].id, alice.id)).isFavorite, true);
  assert.equal((await offers.findById(saved[0].id, bob.id)).isFavorite, false);
  assert.equal((await offers.findById(saved[0].id)).isFavorite, false);
  assert.ok((await offers.find(100, alice.id)).every(({isFavorite}) => isFavorite));
  await users.removeFavorite(alice.id, {offerId: saved[0].id});
  await users.removeFavorite(alice.id, {offerId: saved[0].id});
  assert.equal((await users.getFavoriteOfferIds(alice.id)).length, 64);
  assert.equal((await offers.findById(saved[0].id, alice.id)).isFavorite, false);
  assertPublicUser(await users.findById(alice.id));
});

test('comments update count and average across all ratings, including simultaneous writes', async (t) => {
  const {container} = await fixture(t);
  const author = await createUser(container);
  const offers = container.get(Component.OfferService);
  const comments = container.get(Component.CommentService);
  const model = container.get(Component.CommentModel);
  const offer = await offers.create(offerData(author.id));
  const createComment = (rating) => comments.create({
    text: 'A useful apartment review', rating, authorId: author.id, offerId: offer.id,
    publicationDate: new Date('2000-01-01')
  });
  const first = await createComment(1);
  await createComment(2);
  await createComment(2);
  assert.ok(first.publicationDate instanceof Date);
  assert.ok(first.publicationDate > new Date('2024-01-01'));
  assertPublicUser(first.author);
  assert.equal((await offers.findById(offer.id)).rating, 1.7);
  await Promise.all(Array.from({length: 52}, () => createComment(5)));
  const all = await model.find({offerId: offer.id}).sort({_id: 1});
  await model.bulkWrite(all.map((comment, index) => ({
    updateOne: {
      filter: {_id: comment._id},
      update: {$set: {publicationDate: new Date(Date.UTC(2024, 0, index + 1))}}
    }
  })));
  const latest = await comments.findByOfferId(offer.id);
  assert.equal(latest.length, 50);
  assert.deepEqual(latest.map(({id}) => id), all.slice(5).reverse().map(({id}) => id));
  const details = await offers.findById(offer.id);
  assert.equal(details.commentsCount, 55);
  assert.equal(details.rating, 4.8);
  assert.equal(details.comments, undefined);
  await container.get(Component.OfferModel).updateOne({_id: offer.id}, {
    $set: {ratingSum: 1234, commentsCount: 99, rating: 1}
  });
  await offers.recalculateStatistics(offer.id);
  const recalculated = await offers.findById(offer.id);
  assert.equal(recalculated.commentsCount, 55);
  assert.equal(recalculated.rating, 4.8);
});

test('statistics start at zero and round a half-tenth upward after new ratings', async (t) => {
  const {container} = await fixture(t);
  const author = await createUser(container);
  const offers = container.get(Component.OfferService);
  const comments = container.get(Component.CommentService);
  const offer = await offers.create(offerData(author.id));
  await offers.recalculateStatistics(offer.id);
  const empty = await offers.findById(offer.id);
  assert.equal(empty.rating, 0);
  assert.equal(empty.commentsCount, 0);
  for (const rating of [1, 1, 1, 2]) {
    await comments.create({text: 'An apartment review', rating, authorId: author.id, offerId: offer.id});
  }
  const rated = await offers.findById(offer.id);
  assert.equal(rated.rating, 1.3);
  assert.equal(rated.commentsCount, 4);
  await offers.recalculateStatistics(offer.id);
  assert.equal((await offers.findById(offer.id)).rating, 1.3);
});

test('a failed statistics update removes the new comment and preserves the original error', async (t) => {
  const {container} = await fixture(t);
  const author = await createUser(container);
  const offers = container.get(Component.OfferService);
  const offer = await offers.create(offerData(author.id));
  const failure = new Error('Statistics update failed');
  const comments = new DefaultCommentService(
    container.get(Component.CommentModel),
    container.get(Component.OfferModel),
    container.get(Component.UserModel),
    {addCommentRating: async () => { throw failure; }}
  );
  await assert.rejects(comments.create({
    text: 'An apartment review', rating: 4, authorId: author.id, offerId: offer.id
  }), (error) => error === failure);
  assert.equal(await container.get(Component.CommentModel).countDocuments({offerId: offer.id}), 0);
  const unchanged = await offers.findById(offer.id);
  assert.equal(unchanged.commentsCount, 0);
  assert.equal(unchanged.rating, 0);
});

test('deleting an offer removes its comments and references from every user favorite list', async (t) => {
  const {container} = await fixture(t);
  const owner = await createUser(container);
  const guest = await createUser(container, 'Bob');
  const users = container.get(Component.UserService);
  const offers = container.get(Component.OfferService);
  const comments = container.get(Component.CommentService);
  const deleted = await offers.create(offerData(owner.id));
  const retained = await offers.create(offerData(owner.id));
  for (const user of [owner, guest]) {
    await users.addFavorite(user.id, {offerId: deleted.id});
    await users.addFavorite(user.id, {offerId: retained.id});
  }
  for (const offer of [deleted, retained]) {
    await comments.create({text: 'An apartment review', rating: 4, authorId: guest.id, offerId: offer.id});
  }
  await offers.delete(deleted.id, owner.id);
  assert.equal(await offers.findById(deleted.id), null);
  assert.equal(await container.get(Component.CommentModel).countDocuments({offerId: deleted.id}), 0);
  assert.equal((await comments.findByOfferId(retained.id)).length, 1);
  for (const user of [owner, guest]) {
    assert.deepEqual(await users.getFavoriteOfferIds(user.id), [retained.id]);
    assert.deepEqual((await offers.findFavorites(user.id)).map(({id}) => id), [retained.id]);
  }
});

test('writes reject malformed identifiers and missing related documents without creating records', async (t) => {
  const {container} = await fixture(t);
  const author = await createUser(container);
  const users = container.get(Component.UserService);
  const offers = container.get(Component.OfferService);
  const comments = container.get(Component.CommentService);
  const offer = await offers.create(offerData(author.id));
  await assert.rejects(offers.create(offerData(missingId)), {code: 'NOT_FOUND'});
  await assert.rejects(offers.create(offerData('invalid')), {code: 'INVALID_ARGUMENT'});
  await assert.rejects(offers.update(missingId, author.id, {price: 200}), {code: 'NOT_FOUND'});
  await assert.rejects(users.addFavorite(author.id, {offerId: missingId}), {code: 'NOT_FOUND'});
  await assert.rejects(users.addFavorite(missingId, {offerId: offer.id}), {code: 'NOT_FOUND'});
  await assert.rejects(users.removeFavorite(author.id, {offerId: 'invalid'}), {code: 'INVALID_ARGUMENT'});
  const dto = {text: 'A useful apartment review', rating: 4, authorId: author.id, offerId: offer.id};
  await assert.rejects(comments.create({...dto, offerId: missingId}), {code: 'NOT_FOUND'});
  await assert.rejects(comments.create({...dto, authorId: missingId}), {code: 'NOT_FOUND'});
  await assert.rejects(comments.create({...dto, offerId: 'invalid'}), {code: 'INVALID_ARGUMENT'});
  assert.equal(await container.get(Component.CommentModel).countDocuments(), 0);
  assert.equal((await offers.findById(offer.id)).commentsCount, 0);
});

test('malformed TSV reports the row, preserves completed writes and closes its connection', async (t) => {
  const {container, uri} = await fixture(t);
  const directory = await mkdtemp(join(tmpdir(), 'six-cities-db-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const [header, first] = (await readFile(sample, 'utf8')).split(/\r?\n/);
  const filename = join(directory, 'invalid.tsv');
  await writeFile(filename, `${header}\n${first}\ninvalid\n`);
  await assert.rejects(exec(process.execPath, [cli, '--import', filename, uri]), (error) => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, /:3: Invalid column count/);
    assert.match(error.stderr, /Successfully saved: 1/);
    assert.match(error.stdout, /MongoDB connection closed/);
    return true;
  });
  assert.equal(await container.get(Component.OfferModel).countDocuments(), 1);
});

test('connection failure exits without leaking URI credentials', async () => {
  await assert.rejects(exec(process.execPath, [cli, '--import', sample, 'mongodb://private-user:private-password@127.0.0.1:1/unavailable']), (error) => {
    assert.equal(error.code, 1);
    assert.match(error.stdout, /MongoDB connection failed/);
    assert.match(error.stderr, /Cannot connect to MongoDB/);
    assert.ok(!`${error.stdout}${error.stderr}`.includes('private-password'));
    return true;
  });
});
