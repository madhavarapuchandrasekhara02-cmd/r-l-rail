const { Client } = require('pg');

async function connectToDB() {
  const configs = [
    { user: 'postgres', pass: 'AoRjVTpOEeDbMGEdyAXuNhqZjrMZEqds', port: 5434 },
    { user: 'ral_app', pass: 'AoRjVTpOEeDbMGEdyAXuNhqZjrMZEqds', port: 5434 },
    { user: 'postgres', pass: 'AoRjVTpOEeDbMGEdyAXuNhqZjrMZEqds', port: 5432 } // fallback if they used 5432
  ];

  for (const conf of configs) {
    const client = new Client({
      host: '127.0.0.1',
      port: conf.port,
      user: conf.user,
      password: conf.pass,
      database: 'railway',
      connectionTimeoutMillis: 3000
    });
    try {
      await client.connect();
      console.log(`✅ Connected successfully using user: ${conf.user} on port ${conf.port}`);
      return client;
    } catch (e) {
      // Try next
    }
  }
  throw new Error("Could not connect with any known credentials. Is the SSH tunnel running?");
}

async function run() {
  let client;
  try {
    console.log('Connecting to PostgreSQL database via SSH tunnel...');
    client = await connectToDB();

    console.log('\n[1/2] Updating RAL-1 to be NOT SCHEDULED...');
    const updateRes = await client.query("UPDATE orders SET pickup_date = NULL, pickup_time = NULL WHERE order_number = 'RAL-1'");
    if (updateRes.rowCount > 0) {
      console.log('✅ RAL-1 is now marked as NOT SCHEDULED.');
    } else {
      console.log('⚠️ RAL-1 was not found in the database.');
    }

    console.log('\n[2/2] Deleting fake orders RAL-2 and RAL-3...');
    const res = await client.query("SELECT id FROM orders WHERE order_number IN ('RAL-2', 'RAL-3')");
    const idsToDelete = res.rows.map(row => row.id);

    if (idsToDelete.length > 0) {
      // Delete dependencies first
      await client.query("DELETE FROM order_items WHERE order_id = ANY($1::uuid[])", [idsToDelete]);
      await client.query("DELETE FROM shipments WHERE order_id = ANY($1::uuid[])", [idsToDelete]);

      // Delete the main orders
      const delRes = await client.query("DELETE FROM orders WHERE id = ANY($1::uuid[])", [idsToDelete]);
      console.log(`✅ Successfully deleted ${delRes.rowCount} fake orders from the database!`);
    } else {
      console.log('✅ RAL-2 and RAL-3 are already deleted or do not exist.');
    }

    console.log('\n🎉 All database tasks completed perfectly!');
  } catch (err) {
    console.error('\n❌ Error executing database script:', err.message);
  } finally {
    if (client) await client.end();
  }
}

run();
