const { Client } = require('pg');

async function run() {
  // Connect to the DB using the same SSH tunnel credentials as before
  const client = new Client({
    host: '127.0.0.1',
    port: 5434,
    user: 'postgres',
    password: 'AoRjVTpOEeDbMGEdyAXuNhqZjrMZEqds',
    database: 'railway',
  });

  try {
    await client.connect();
    console.log('✅ Connected to PostgreSQL via SSH tunnel');

    console.log('Creating cron_sync_log table...');
    
    await client.query(`
      CREATE TABLE IF NOT EXISTS cron_sync_log (
        id SERIAL PRIMARY KEY,
        ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        success BOOLEAN NOT NULL,
        shipped_count INT DEFAULT 0,
        delivered_count INT DEFAULT 0,
        rto_count INT DEFAULT 0,
        stale_cleaned INT DEFAULT 0,
        error TEXT,
        duration_ms INT
      )
    `);

    console.log('✅ Table cron_sync_log created successfully!');
    console.log('The green banner in the Admin Dashboard is now active.');

  } catch (err) {
    console.error('❌ Error:', err.message);
  } finally {
    await client.end();
    process.exit(0);
  }
}

run();
