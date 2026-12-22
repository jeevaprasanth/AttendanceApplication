import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({
  path: path.resolve(__dirname, '../../.env')
});

const host = process.env.MYSQL_HOST || 'localhost';
const isLoopback = ['localhost', '127.0.0.1', '::1'].includes(host.toLowerCase());

export const mysqlConfig = {
  host,
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  dateStrings: true,
  waitForConnections: true,
  connectionLimit: Number(process.env.MYSQL_POOL_LIMIT || 25),
  maxIdle: 10,
  idleTimeout: 60000,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  connectTimeout: 10000,

  ...(process.env.MYSQL_CA_CERT
    ? {
        ssl: {
          ca: fs.readFileSync(process.env.MYSQL_CA_CERT),
          rejectUnauthorized: true
        }
      }
    : isLoopback
    ? { allowPublicKeyRetrieval: true }
    : {})
};

let pool = null;

export async function initPool() {
  pool = mysql.createPool(mysqlConfig);
  pool.on('error', (err) => {
    console.error('[DB] Pool error:', err?.code || err?.message);
  });
  await pool.query('SELECT 1');
  return pool;
}

export function getPool() {
  if (!pool) {
    throw new Error('MySQL connection pool is not initialized.');
  }
  return pool;
}

export async function withTransaction(workFn, { maxDeadlockRetries = 2 } = {}) {
  for (let attempt = 0; attempt <= maxDeadlockRetries; attempt += 1) {
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      const result = await workFn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      try {
        await conn.rollback();
      } catch {
        // ignore rollback errors
      }
      if (err?.code === 'ER_LOCK_DEADLOCK' && attempt < maxDeadlockRetries) {
        const delayMs = 15 + Math.floor(Math.random() * 35);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw err;
    } finally {
      conn.release();
    }
  }
}

export function getDbStatus() {
  return {
    connected: Boolean(pool),
    engine: 'MySQL 8.0',
    mode: 'mysql',
    host: mysqlConfig.host,
    port: mysqlConfig.port,
    database: mysqlConfig.database,
  };
}

export function classifyDbError(err) {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '');
  const isTransient =
    [
      'PROTOCOL_CONNECTION_LOST',
      'ECONNRESET',
      'ECONNREFUSED',
      'ETIMEDOUT',
      'EPIPE',
      'ER_LOCK_DEADLOCK',
      'ER_LOCK_WAIT_TIMEOUT',
      'POOL_CLOSED',
    ].includes(code) ||
    msg.includes('connection pool is not initialized') ||
    msg.includes('Connection lost') ||
    msg.includes('Too many connections');

  if (isTransient) {
    return Object.assign(new Error('Database temporarily unavailable. Please retry.'), {
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      retryable: true,
      dbCategory: code || 'CONNECTION_TRANSIENT',
    });
  }

  return Object.assign(new Error('Unable to complete database operation. Please retry.'), {
    statusCode: 500,
    code: 'DATABASE_TRANSACTION_FAILED',
    retryable: true,
    dbCategory: code || 'QUERY_FAILURE',
  });
}

export async function checkDbHealth() {
  if (!pool) return false;
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
