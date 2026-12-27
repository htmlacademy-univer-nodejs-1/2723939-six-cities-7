import {createHash, randomBytes} from 'node:crypto';
import {realpath} from 'node:fs/promises';
import {extname} from 'node:path';
import {inject, injectable} from 'inversify';
import {Command} from '../command.interface.js';
import {TSVFileReader} from '../../shared/file-reader/tsv-file-reader.js';
import {ImportedOffer, parseOffer, TSV_HEADER} from '../../shared/offer-parser.js';
import {DatabaseClient} from '../../shared/libs/database/database-client.interface.js';
import {Logger} from '../../shared/libs/logger/logger.interface.js';
import {UserService} from '../../shared/modules/user/user-service.interface.js';
import {OfferService} from '../../shared/modules/offer/offer-service.interface.js';
import {RestConfigService} from '../../shared/libs/config/rest.config.js';
import {getDatabaseUri} from '../../shared/libs/database/database-uri.js';
import {Component} from '../../shared/types/component.enum.js';

const PASSWORD_BYTES = 9;
const ARGUMENT_COUNT = {min: 1, max: 2} as const;
const IMPORT_USAGE = 'Usage: --import <filepath.tsv> [mongodb-uri]';

@injectable()
export class ImportCommand implements Command {
  public readonly name = '--import';

  constructor(
    @inject(Component.DatabaseClient) private readonly database: DatabaseClient,
    @inject(Component.UserService) private readonly users: UserService,
    @inject(Component.OfferService) private readonly offers: OfferService,
    @inject(Component.Logger) private readonly logger: Logger
  ) {}

  public async execute(...parameters: string[]): Promise<void> {
    const [filename, uri] = ImportCommand.parseParameters(parameters);
    const source = await realpath(filename);
    try {
      await this.database.connect(uri);
      const {count, skipped} = await this.importFile(source);
      this.logger.info(`Сохранено предложений: ${count}. Пропущено строк: ${skipped}.`);
    } finally {
      await this.database.disconnect();
    }
  }

  private static parseParameters(parameters: string[]): [string, string] {
    const [filename, uri] = parameters;
    if (parameters.length < ARGUMENT_COUNT.min || parameters.length > ARGUMENT_COUNT.max) {
      throw new Error(IMPORT_USAGE);
    }
    if (extname(filename).toLowerCase() !== '.tsv') {
      throw new Error(IMPORT_USAGE);
    }
    const address = uri ?? getDatabaseUri(new RestConfigService());
    if (!/^mongodb(?:\+srv)?:\/\/\S+$/.test(address)) {
      throw new Error(IMPORT_USAGE);
    }
    return [filename, address];
  }

  private async importFile(filename: string): Promise<{count: number; skipped: number}> {
    const batch = createHash('sha256').update(filename).digest('hex');
    let count = 0;
    let skipped = 0;
    let lineNumber = 0;
    for await (const line of new TSVFileReader(filename).read()) {
      lineNumber++;
      if (!line.trim() || (lineNumber === 1 && line === TSV_HEADER)) {
        continue;
      }
      try {
        const importHash = createHash('sha256').update(line).digest('hex');
        const result = await this.saveOffer(parseOffer(line), `${batch}:${lineNumber}`, importHash);
        if (result === 'saved') {
          count++;
          continue;
        }
        skipped++;
        if (result === 'changed') {
          this.logger.warn(`${filename}:${lineNumber}: строка изменилась. Сохранённое предложение осталось прежним.`);
        }
        if (result === 'unknown') {
          this.logger.warn(`${filename}:${lineNumber}: исходный хеш отсутствует. Сравнить содержимое невозможно.`);
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`${filename}:${lineNumber}: ${message}. Successfully saved: ${count}. Skipped: ${skipped}.`);
      }
    }
    return {count, skipped};
  }

  private async saveOffer(data: ImportedOffer, importKey: string, importHash: string):
    Promise<'saved' | 'unchanged' | 'changed' | 'unknown'> {
    return this.database.transaction(async (session) => {
      const previous = await this.offers.findImport(importKey, session);
      if (previous && !previous.importHash) {
        return 'unknown';
      }
      if (previous) {
        return previous.importHash === importHash ? 'unchanged' : 'changed';
      }
      const {author} = data;
      const user = await this.users.findByEmail(author.email, session)
        ?? await this.users.create({...author, password: randomBytes(PASSWORD_BYTES).toString('base64url')}, session);
      await this.offers.create({...data, authorId: user.id}, data.rating, {session, importKey, importHash});
      return 'saved';
    });
  }
}
