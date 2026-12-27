import {isIPv6} from 'node:net';
import {Config} from '../config/config.interface.js';

export function getDatabaseUri(config: Config): string {
  const host = config.get('DB_HOST');
  const address = isIPv6(host) ? `[${host}]` : host;
  return `mongodb://${address}:${config.get('DB_PORT')}/${encodeURIComponent(config.get('DB_NAME'))}?directConnection=true`;
}
