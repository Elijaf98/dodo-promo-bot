import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { config } from '../config/index.js';
import * as schema from './schema.js';

const pool = new Pool({
  connectionString: config.DATABASE_URL,
});

// Проверка подключения при старте
pool.on('error', (err) => {
  console.error('Ошибка PostgreSQL пула:', err);
});

export const db = drizzle(pool, {
  schema,
  logger: config.NODE_ENV === 'development',
});

export { pool };
