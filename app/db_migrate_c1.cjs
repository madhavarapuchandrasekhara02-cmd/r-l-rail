const { Client } = require('pg');

async function run() {
  const client = new Client({
    host: '127.0.0.1',
    port: 5434,
    user: 'postgres',
    password: 'AoRjVTpOEeDbMGEdyAXuNhqZjrMZEqds',
    database: 'railway',
  });

  try {
    await client.connect();
    console.log('Connected to PostgreSQL via SSH tunnel on 127.0.0.1:5434');

    // Step 1: Check if columns exist
    const colCheck = await client.query(`
      SELECT column_name FROM information_schema.columns 
      WHERE table_name = 'orders' AND column_name IN ('razorpay_order_id', 'razorpay_payment_id')
    `);
    console.log('Existing columns:', colCheck.rows.map(r => r.column_name));

    // Step 2: Add razorpay_order_id if missing
    if (!colCheck.rows.find(r => r.column_name === 'razorpay_order_id')) {
      await client.query('ALTER TABLE orders ADD COLUMN razorpay_order_id VARCHAR(255)');
      console.log('Added razorpay_order_id column');
    } else {
      console.log('razorpay_order_id column already exists');
    }

    // Step 3: Add razorpay_payment_id if missing
    if (!colCheck.rows.find(r => r.column_name === 'razorpay_payment_id')) {
      await client.query('ALTER TABLE orders ADD COLUMN razorpay_payment_id VARCHAR(255)');
      console.log('Added razorpay_payment_id column');
    } else {
      console.log('razorpay_payment_id column already exists');
    }

    // Step 4: Add an index on razorpay_order_id for fast webhook lookups
    await client.query('CREATE INDEX IF NOT EXISTS idx_orders_razorpay_order_id ON orders(razorpay_order_id)');
    console.log('Created index on razorpay_order_id');

    // Step 5: Verify columns exist now
    const verifyCheck = await client.query(`
      SELECT column_name, data_type FROM information_schema.columns 
      WHERE table_name = 'orders' AND column_name IN ('razorpay_order_id', 'razorpay_payment_id')
    `);
    console.log('Verified columns:', verifyCheck.rows);

    console.log('\nDatabase migration completed successfully!');
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
    process.exit(0);
  }
}

run();
