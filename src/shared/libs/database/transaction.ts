import type {ClientSession, Connection} from 'mongoose';

export async function runTransaction<T>(connection: Connection, work: (session: ClientSession) => Promise<T>): Promise<T> {
  // Mongoose 7 типизирует результат transaction как void. При повторе сохраняем результат последней попытки.
  let result!: T;
  await connection.transaction(async (session) => {
    result = await work(session);
  });
  return result;
}
