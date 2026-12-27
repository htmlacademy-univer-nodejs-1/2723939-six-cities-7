#!/usr/bin/env node
import {createRestContainer} from './rest/rest.container.js';
import {Application} from './rest/application.js';
import {Logger} from './shared/libs/logger/logger.interface.js';
import {Component} from './shared/types/component.enum.js';

async function bootstrap(): Promise<void> {
  const container = createRestContainer(process.argv.includes('--pretty'));
  const logger = container.get<Logger>(Component.Logger);
  try {
    const application = container.get<Application>(Component.Application);
    await application.init();
    const stop = async () => {
      try {
        await application.stop();
      } catch (error) {
        logger.error('Application shutdown failed.', error);
        process.exitCode = 1;
      }
    };
    process.once('SIGINT', () => stop());
    process.once('SIGTERM', () => stop());
  } catch (error: unknown) {
    logger.error('Application initialization failed.', error);
    process.exitCode = 1;
  }
}

await bootstrap();
