import axios from 'axios';
import chalk from 'chalk';
import {extname} from 'node:path';
import {Command} from '../command.interface.js';
import {TSVFileWriter} from '../../shared/file-writer/tsv-file-writer.js';
import {OfferGenerator} from '../../shared/offer-generator.js';
import {validateMockData} from '../../shared/mock-data-validator.js';
import {TSV_HEADER} from '../../shared/offer-parser.js';
import {serializeOffer} from '../../shared/offer-serializer.js';
import {MockServerData} from '../../types/mock-server-data.type.js';

const ARGUMENT_COUNT = 3;
const USAGE = 'Usage: --generate <positive integer> <filepath.tsv> <http(s) url>';
const REQUEST_TIMEOUT_MS = 10000;
const SUPPORTED_PROTOCOLS = ['http:', 'https:'];

type GenerateOptions = {
  count: number;
  filename: string;
  url: URL;
};

export class GenerateCommand implements Command {
  public readonly name = '--generate';

  public async execute(...parameters: string[]): Promise<void> {
    const {count, filename, url} = GenerateCommand.parseParameters(parameters);
    const data = await GenerateCommand.loadMockData(url);
    const generator = new OfferGenerator(data);
    await new TSVFileWriter(filename).write(GenerateCommand.generateLines(generator, count));
    console.info(chalk.green.bold(`Создано предложений: ${count}. Файл: ${filename}`));
  }

  private static parseParameters(parameters: string[]): GenerateOptions {
    const [amount, filename, address] = parameters;
    if (parameters.length !== ARGUMENT_COUNT || !/^\d+$/.test(amount)) {
      throw new Error(USAGE);
    }
    const count = Number(amount);
    if (!Number.isSafeInteger(count) || count < 1) {
      throw new Error(USAGE);
    }
    if (extname(filename).toLowerCase() !== '.tsv') {
      throw new Error(USAGE);
    }
    const url = new URL(address);
    if (!SUPPORTED_PROTOCOLS.includes(url.protocol)) {
      throw new Error('Mock server URL must use HTTP or HTTPS.');
    }
    return {count, filename, url};
  }

  private static async loadMockData(url: URL): Promise<MockServerData> {
    const {data} = await axios.get<unknown>(url.href, {timeout: REQUEST_TIMEOUT_MS});
    validateMockData(data);
    return data;
  }

  private static *generateLines(generator: OfferGenerator, count: number): Generator<string> {
    yield `${TSV_HEADER}\n`;
    for (let index = 0; index < count; index++) {
      yield `${serializeOffer(generator.generate())}\n`;
    }
  }
}
