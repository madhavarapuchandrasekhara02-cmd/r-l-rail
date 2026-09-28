import { Pool } from 'pg'

const globalForDb = globalThis as unknown as {
  pool: Pool | undefined
  migrationPromise: Promise<void> | undefined
}

function getPool(): Pool {
  if (!globalForDb.pool) {
    const isLocalOrDirect = 
      process.env.DATABASE_URL?.includes('localhost') || 
      process.env.DATABASE_URL?.includes('127.0.0.1') || 
      process.env.DATABASE_URL?.includes('200.141.0.240') || 
      process.env.DATABASE_URL?.includes('roots-leaves-db')

    const sslOption = isLocalOrDirect
      ? false
      : process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true'
        ? { rejectUnauthorized: true }
        : { rejectUnauthorized: false }

    globalForDb.pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: sslOption,
      max: 15,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      statement_timeout: 30000,
    })
    globalForDb.pool.on('error', (err) => {
      console.error('[DB Pool] Unexpected error on idle client:', err)
    })
  }
  return globalForDb.pool
}

// Blocking migration: runs once, caches the promise so it's never re-executed.
// Every call to ensureMigration() returns the same promise.
async function runMigration(): Promise<void> {
  const pool = getPool()
  try {
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_date VARCHAR(50);`)
    console.log('[DB Migrate] ✅ pickup_date column ready')
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_time VARCHAR(50);`)
    console.log('[DB Migrate] ✅ pickup_time column ready')
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_viewed_exception BOOLEAN DEFAULT false;`)
    console.log('[DB Migrate] ✅ is_viewed_exception column ready')
  } catch (e: any) {
    console.error('[DB Migrate] migration failed:', e.message)
    globalForDb.migrationPromise = undefined;
    throw e;
  }
}

function ensureMigration(): Promise<void> {
  if (!globalForDb.migrationPromise) {
    globalForDb.migrationPromise = runMigration()
  }
  return globalForDb.migrationPromise
}

async function transaction<T>(callback: (client: { query: (text: string, params?: any[]) => Promise<any> }) => Promise<T>): Promise<T> {
  const pool = getPool()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await callback({ query: (text, params) => client.query(text, params) })
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export const db = {
  query: (text: string, params?: any[]) => getPool().query(text, params),
  transaction,
  /** Await this before any query that touches pickup_date / pickup_time */
  ensureMigration,
}
