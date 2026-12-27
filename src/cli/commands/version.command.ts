import chalk from 'chalk';
import {Command} from '../command.interface.js';
import {readFile} from 'node:fs/promises';

const PACKAGE_JSON_PATH = new URL('../../../package.json', import.meta.url);

export class VersionCommand implements Command {
  public readonly name = '--version';

  public async execute(...parameters: string[]): Promise<void> {
    if (parameters.length) {
      throw new Error('Usage: --version');
    }
    const version = await VersionCommand.getVersion();
    console.info(chalk.cyan.bold(version));
  }

  private static async getVersion(): Promise<string> {
    const content = await readFile(PACKAGE_JSON_PATH, 'utf-8');
    const packageJson: {version?: unknown} = JSON.parse(content);
    if (typeof packageJson.version !== 'string' || !packageJson.version) {
      throw new Error('package.json must contain a version string.');
    }
    return packageJson.version;
  }
}
