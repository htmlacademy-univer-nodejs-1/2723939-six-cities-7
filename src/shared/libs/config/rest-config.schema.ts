import convict from 'convict';
import validatorFormats from 'convict-format-with-validator';
import {RestConfig} from './rest-config.type.js';

const PORT_LIMITS = {min: 1, max: 65535} as const;

function validateRequiredText(value: unknown): void {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('must be a non-empty string');
  }
}

convict.addFormats(validatorFormats);
convict.addFormat({
  name: 'required-port',
  coerce: (value: unknown) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  validate: (value: unknown) => {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < PORT_LIMITS.min || value > PORT_LIMITS.max) {
      throw new Error('must be an integer between 1 and 65535');
    }
  }
});

export const REST_CONFIG_SCHEMA: convict.Schema<RestConfig> = {
  PORT: {
    doc: 'Port for the REST API service.',
    format: 'required-port',
    default: null,
    env: 'PORT'
  },
  DB_HOST: {
    doc: 'Database server IPv4 or IPv6 address.',
    format: 'ipaddress',
    default: null,
    env: 'DB_HOST',
    sensitive: true
  },
  DB_PORT: {
    doc: 'MongoDB server port.',
    format: 'required-port',
    default: null,
    env: 'DB_PORT'
  },
  DB_NAME: {
    doc: 'MongoDB database name.',
    format: validateRequiredText,
    default: null,
    env: 'DB_NAME'
  },
  UPLOAD_DIRECTORY: {
    doc: 'Directory for uploaded files.',
    format: validateRequiredText,
    default: null,
    env: 'UPLOAD_DIRECTORY'
  },
  PUBLIC_URL: {
    doc: 'Public HTTP(S) origin for static resources.',
    format: (value: unknown) => {
      validateRequiredText(value);
      const url = new URL(String(value));
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
        || url.pathname !== '/' || url.search || url.hash) {
        throw new Error('must be an HTTP or HTTPS origin without credentials or a path');
      }
    },
    default: null,
    env: 'PUBLIC_URL'
  }
};
