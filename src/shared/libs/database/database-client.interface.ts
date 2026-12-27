import type {ClientSession} from 'mongoose';

export interface DatabaseClient {
  transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T>;
  connect(uri: string): Promise<void>;
  disconnect(): Promise<void>;
}
