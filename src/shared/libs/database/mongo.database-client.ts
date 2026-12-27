import {inject, injectable} from 'inversify';
import type {ClientSession, Connection} from 'mongoose';
import {Component} from '../../types/component.enum.js';
import {Logger} from '../logger/logger.interface.js';
import {runTransaction} from './transaction.js';
import {DatabaseClient} from './database-client.interface.js';

@injectable()
export class MongoDatabaseClient implements DatabaseClient {
  constructor(
    @inject(Component.Connection) private readonly connection: Connection,
    @inject(Component.Logger) private readonly logger: Logger
  ) {}

  public async connect(uri: string): Promise<void> {
    this.logger.info('Connecting to MongoDB...');
    try {
      await this.connection.openUri(uri, {serverSelectionTimeoutMS: 5000});
      const hello = await this.connection.db.admin().command({hello: 1});
      if (!hello.setName && hello.msg !== 'isdbgrid') {
        throw new Error('MongoDB transactions require a replica set.');
      }
      await Promise.all(Object.values(this.connection.models).map((model) => model.init()));
      this.logger.info('MongoDB connection established.');
    } catch {
      this.logger.error('MongoDB connection failed.');
      throw new Error('Cannot connect to MongoDB. Check the connection settings and server availability.');
    }
  }

  public async transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    return runTransaction(this.connection, work);
  }

  public async disconnect(): Promise<void> {
    await this.connection.close();
    this.logger.info('MongoDB connection closed.');
  }
}
