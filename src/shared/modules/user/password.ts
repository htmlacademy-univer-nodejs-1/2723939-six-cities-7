import {randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

const deriveKey = promisify(scrypt);
const SALT_BYTES = 16;
const KEY_LENGTH = 64;
const ALGORITHM = 'scrypt';

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const key = await deriveKey(password, salt, KEY_LENGTH) as Buffer;
  return `${ALGORITHM}$${salt}$${key.toString('hex')}`;
}

export async function matchesPassword(password: string, stored?: string): Promise<boolean> {
  const [algorithm, salt, hash] = stored?.split('$') ?? [];
  const expected = Buffer.from(hash ?? '', 'hex');
  // Выполняем одинаковую по стоимости проверку для неизвестного пользователя.
  const key = await deriveKey(password, salt ?? 'missing-account', KEY_LENGTH) as Buffer;
  return algorithm === ALGORITHM && expected.length === key.length && timingSafeEqual(key, expected);
}
