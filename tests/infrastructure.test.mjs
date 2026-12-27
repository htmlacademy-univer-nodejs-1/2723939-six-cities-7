import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {test} from 'node:test';
import {createRestContainer} from '../dist/rest/rest.container.js';
import {Component} from '../dist/shared/types/component.enum.js';

const exec = promisify(execFile);
const entrypoint = fileURLToPath(new URL('../dist/main.rest.js', import.meta.url));
const containerUrl = new URL('../dist/rest/rest.container.js', import.meta.url).href;
const validEnv = {
  PORT: '4310', DB_HOST: '127.0.0.1', DB_PORT: '27017', DB_NAME: 'six_cities',
  UPLOAD_DIRECTORY: 'uploads', PUBLIC_URL: 'https://example.org'
};

async function createFixture(t, content) {
  const directory = await mkdtemp(join(tmpdir(), 'six-cities-infrastructure-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  if (content !== undefined) {
    await writeFile(join(directory, '.env'), content);
  }
  return directory;
}

function run(directory, variables = {}, args = [], withDatabaseStub = false) {
  const env = {...process.env};
  for (const key of Object.keys(validEnv)) {
    delete env[key];
  }
  const script = `
    const {createRestContainer} = await import(${JSON.stringify(containerUrl)});
    const container = createRestContainer(process.argv.includes('--pretty'));
    container.rebind('DatabaseClient').toConstantValue({connect: async () => {}, disconnect: async () => {}});
    const application = container.get('Application');
    await application.init();
    await application.stop();
  `;
  const command = withDatabaseStub ? ['--input-type=module', '-e', script, '--'] : [entrypoint];
  return exec(process.execPath, [...command, ...args], {cwd: directory, env: {...env, ...variables}});
}

test('application loads .env, logs its port as JSON and keeps secrets out of logs', async (t) => {
  const directory = await createFixture(t, Object.entries(validEnv).map(([key, value]) => `${key}=${value}`).join('\n'));
  const {stdout, stderr} = await run(directory, {}, [], true);
  const log = JSON.parse(stdout.trim());
  assert.equal(log.level, 30);
  assert.match(log.msg, /Application initialized\. Port: 4310\./);
  assert.equal(stderr, '');
  assert.ok(!stdout.includes(validEnv.DB_HOST));
  const overridden = await run(directory, {PORT: '4311'}, [], true);
  assert.match(JSON.parse(overridden.stdout).msg, /Port: 4311/);
});

test('environment variables work without .env and accept IPv4 and IPv6', async (t) => {
  const directory = await createFixture(t);
  for (const DB_HOST of ['127.0.0.1', '::1']) {
    const {stdout} = await run(directory, {...validEnv, DB_HOST}, [], true);
    assert.equal(JSON.parse(stdout).level, 30);
  }
});

test('each required variable must be present; failures use the logger and exit 1', async (t) => {
  const directory = await createFixture(t);
  for (const key of Object.keys(validEnv)) {
    const variables = {...validEnv};
    delete variables[key];
    await assert.rejects(run(directory, variables), (error) => {
      assert.equal(error.code, 1);
      const log = JSON.parse(error.stdout.trim());
      assert.equal(log.level, 50);
      assert.match(log.msg, /initialization failed/);
      assert.ok(log.err.message.includes(key));
      assert.ok(!error.stdout.includes('Application initialized.'));
      return true;
    });
  }
});

test('invalid ports, database addresses and invalid public origins are rejected', async (t) => {
  const directory = await createFixture(t);
  const invalid = [
    ...['', '0', '-1', '65536', '3.5', '3000abc', 'NaN', ' '].map((PORT) => ({PORT})),
    ...['', 'localhost', '999.1.2.3', 'mongodb://127.0.0.1'].map((DB_HOST) => ({DB_HOST})),
    {DB_PORT: '0'}, {DB_NAME: ' '}, {UPLOAD_DIRECTORY: ''}, {PUBLIC_URL: ''}, {PUBLIC_URL: 'ftp://example.org'}, {PUBLIC_URL: 'https://example.org/path'}
  ];
  for (const variables of invalid) {
    await assert.rejects(run(directory, {...validEnv, ...variables}), {code: 1});
  }
});

test('pretty logs work and preserve the failure exit code', async (t) => {
  const directory = await createFixture(t);
  const {stdout} = await run(directory, validEnv, ['--pretty'], true);
  assert.match(stdout, /INFO/);
  assert.match(stdout, /Application initialized\. Port: 4310\./);
  await assert.rejects(run(directory, {}, ['--pretty']), (error) => {
    assert.equal(error.code, 1);
    assert.match(error.stdout, /ERROR/);
    return true;
  });
});

function applicationFixture(port) {
  const container = createRestContainer();
  const messages = [];
  const connections = [];
  container.rebind(Component.Logger).toConstantValue({info: (message) => messages.push(message)});
  const config = {PORT: port, DB_HOST: '::1', DB_PORT: 27018, DB_NAME: 'test', UPLOAD_DIRECTORY: 'uploads', PUBLIC_URL: 'https://example.org'};
  container.rebind(Component.Config).toConstantValue({get: (key) => config[key]});
  container.rebind(Component.DatabaseClient).toConstantValue({
    connect: async (uri) => connections.push(uri),
    disconnect: async () => connections.push('disconnected')
  });
  return {container, application: container.get(Component.Application), connections, messages};
}

test('container injects replaceable dependencies and shares singleton instances', async () => {
  const {container, application, connections, messages} = applicationFixture(0);
  assert.equal(container.get(Component.Application), application);
  assert.equal(container.get(Component.Logger), container.get(Component.Logger));
  const server = await application.init();
  try {
    assert.deepEqual(connections, ['mongodb://[::1]:27018/test?directConnection=true']);
    assert.deepEqual(messages, [`Application initialized. Port: ${server.address().port}.`]);
  } finally {
    await application.stop();
  }
});

test('an occupied HTTP port rejects startup and closes the database connection', async (t) => {
  const occupied = createServer().listen(0);
  t.after(() => occupied.close());
  await once(occupied, 'listening');
  const {application, connections, messages} = applicationFixture(occupied.address().port);
  await assert.rejects(application.init(), {code: 'EADDRINUSE'});
  assert.deepEqual(connections, ['mongodb://[::1]:27018/test?directConnection=true', 'disconnected']);
  assert.deepEqual(messages, []);
});
