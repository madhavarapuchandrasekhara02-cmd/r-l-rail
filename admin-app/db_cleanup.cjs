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
    console.log('✅ Connected to database via SSH tunnel');

    // 1. Show current orders
    console.log('\n📋 Current orders:');
    const orders = await client.query('SELECT id, order_number, status, pickup_date FROM orders ORDER BY order_number');
    orders.rows.forEach(r => {
      console.log(`  ${r.order_number} | status: ${r.status} | pickup: ${r.pickup_date || 'NULL'} | id: ${r.id}`);
    });

    // 2. Find RAL-2 and RAL-3 order IDs
    const toDelete = await client.query("SELECT id, order_number FROM orders WHERE order_number IN ('RAL-2', 'RAL-3')");
    const deleteIds = toDelete.rows.map(r => r.id);

    if (deleteIds.length > 0) {
      console.log(`\n🗑️  Deleting ${deleteIds.length} fake orders: ${toDelete.rows.map(r => r.order_number).join(', ')}`);

      // Delete related shipments first
      const shipDel = await client.query('DELETE FROM shipments WHERE order_id = ANY($1)', [deleteIds]);
      console.log(`   Deleted ${shipDel.rowCount} related shipments`);

      // Delete related order items
      const itemDel = await client.query('DELETE FROM order_items WHERE order_id = ANY($1)', [deleteIds]);
      console.log(`   Deleted ${itemDel.rowCount} related order items`);

      // Delete the orders themselves
      const orderDel = await client.query('DELETE FROM orders WHERE id = ANY($1)', [deleteIds]);
      console.log(`   Deleted ${orderDel.rowCount} orders`);
    } else {
      console.log('\n⚠️  RAL-2 and RAL-3 not found in database (may already be deleted)');
    }

    // 3. Reset RAL-1 pickup_date to NULL
    console.log('\n🔄 Resetting RAL-1 scheduled pickup...');
    const ral1Update = await client.query(
      "UPDATE orders SET pickup_date = NULL WHERE order_number = 'RAL-1' RETURNING order_number, status, pickup_date"
    );
    if (ral1Update.rows.length > 0) {
      const r = ral1Update.rows[0];
      console.log(`   ✅ RAL-1 pickup_date set to NULL (status: ${r.status})`);
    } else {
      console.log('   ⚠️  RAL-1 not found');
    }

    // 4. Also reset RAL-1 status back to Paid so you can re-process from scratch
    // Uncomment the next line if you also want to reset status to 'Paid':
    // await client.query("UPDATE orders SET status = 'Paid', pickup_date = NULL WHERE order_number = 'RAL-1'");

    // 5. Verify final state
    console.log('\n📋 Final orders:');
    const finalOrders = await client.query('SELECT id, order_number, status, pickup_date FROM orders ORDER BY order_number');
    finalOrders.rows.forEach(r => {
      console.log(`  ${r.order_number} | status: ${r.status} | pickup: ${r.pickup_date || 'NULL'} | id: ${r.id}`);
    });

    console.log('\n🎉 Done! Database cleaned up successfully.');
    await client.end();
  } catch (e) {
    console.error('❌ Error:', e.message);
    await client.end();
  }
}

run();
