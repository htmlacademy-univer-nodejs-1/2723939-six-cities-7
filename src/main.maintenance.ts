import {readdir} from 'node:fs/promises';
import {createCliContainer} from './cli/cli.container.js';
import {RestConfigService} from './shared/libs/config/rest.config.js';
import {getDatabaseUri} from './shared/libs/database/database-uri.js';
import {DatabaseClient} from './shared/libs/database/database-client.interface.js';
import {Component} from './shared/types/component.enum.js';
import {OfferService} from './shared/modules/offer/offer-service.interface.js';
import {OfferEntity} from './shared/modules/offer/offer.entity.js';
import {UserEntity} from './shared/modules/user/user.entity.js';
import {deleteAvatar, getAvatarDirectory, isManagedAvatar} from './rest/users/avatar-storage.js';
import {Model} from 'mongoose';

async function checkAvatars(users: Model<UserEntity>, directory: string, apply: boolean): Promise<void> {
  let files: string[];
  try {
    files = await readdir(getAvatarDirectory(directory));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return;
    }
    throw error;
  }
  for (const name of files) {
    const avatar = `avatars/${name}`;
    if (isManagedAvatar(avatar) && !await users.exists({avatar})) {
      console.info(`Unused avatar: ${avatar}`);
      if (apply) {
        await deleteAvatar(avatar, directory);
      }
    }
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const apply = args.length === 1 && args[0] === '--apply';
  if (args.length && !apply) {
    throw new Error('Usage: maintenance [--apply]');
  }
  const config = new RestConfigService();
  const container = createCliContainer();
  const database = container.get<DatabaseClient>(Component.DatabaseClient);
  const offers = container.get<OfferService>(Component.OfferService);
  const model = container.get<Model<OfferEntity>>(Component.OfferModel);
  const users = container.get<Model<UserEntity>>(Component.UserModel);
  try {
    await database.connect(getDatabaseUri(config));
    console.info(`Database: ${config.get('DB_NAME')}. Mode: ${apply ? 'apply' : 'preview'}`);
    let count = 0;
    for await (const offer of model.find().select('_id').cursor()) {
      if (apply) {
        await offers.recalculateStatistics(offer.id);
      }
      count++;
    }
    console.info(`Offers checked: ${count}`);
    await checkAvatars(users, config.get('UPLOAD_DIRECTORY'), apply);
  } finally {
    await database.disconnect();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
