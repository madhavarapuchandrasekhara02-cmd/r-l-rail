import { NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'

import { db } from '../../../../../api/lib/db'
import { env } from '../../../../lib/env'

const DELHIVERY_API_TOKEN = env.DELHIVERY_API_TOKEN
const DELHIVERY_BASE = env.DELHIVERY_BASE_URL
const CRON_SECRET = env.CRON_SECRET

export async function GET(req: Request) {
  const startTime = Date.now()

  // 1. Authenticate via Bearer token
  const authHeader = req.headers.get('authorization') || ''
  const token = authHeader.replace('Bearer ', '').trim()

  if (!CRON_SECRET || !token || token !== CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // (Table creation is handled via database migrations)

    // 3. Guard: Require Delhivery API credentials
    if (!DELHIVERY_API_TOKEN || DELHIVERY_API_TOKEN === 'your-delhivery-api-token') {
      const result = { success: false, error: 'Delhivery API token not configured' }
      await logCronResult(result, 0, 0, 0, 0, startTime)
      return NextResponse.json(result)
    }

    // 4. Fetch up to 200 active Delhivery orders (sorted oldest first for fair rotation)
    const { rows: activeOrders } = await db.query(`
      SELECT s.waybill, o.id as order_id
      FROM shipments s
      JOIN orders o ON s.order_id = o.id
      WHERE o.status IN ('Packed', 'Shipped')
        AND (s.courier_partner IS NULL OR s.courier_partner = 'Delhivery' OR s.courier_partner = '')
        AND s.waybill IS NOT NULL
        AND s.waybill != 'UNSERVICEABLE'
        AND s.waybill NOT LIKE 'MANUAL-%'
      ORDER BY o.updated_at ASC
      LIMIT 1000
    `)

    const shippedIds: string[] = []
    const deliveredIds: string[] = []
    const rtoIds: string[] = []

    if (activeOrders && activeOrders.length > 0) {
      // 5. Chunk into batches of 50 waybills (Delhivery's recommended batch size)
      const chunkSize = 50

      for (let i = 0; i < activeOrders.length; i += chunkSize) {
        const chunk = activeOrders.slice(i, i + chunkSize)
        const waybills = chunk.map((o: any) => o.waybill).join(',')

        try {
          const res = await fetch(
            `${DELHIVERY_BASE}/api/v1/packages/json/?waybill=${waybills}`,
            { headers: { 'Authorization': `Token ${DELHIVERY_API_TOKEN}` } }
          )

          if (!res.ok) {
            console.error(`[Cron Sync] Delhivery API returned ${res.status}`)
            continue
          }

          const data = await res.json()
          if (!data || !data.ShipmentData) continue

          for (const item of data.ShipmentData) {
            const awb = item.Shipment.AWB
            const status = item.Shipment.Status.Status.toUpperCase()

            const order = chunk.find((o: any) => o.waybill === awb)
            if (!order) continue

            if (['DELIVERED'].includes(status)) {
              deliveredIds.push(order.order_id)
            } else if (['DISPATCHED', 'IN TRANSIT', 'PENDING'].includes(status)) {
              shippedIds.push(order.order_id)
            } else if (status.includes('RTO') || status.includes('RETURN')) {
              rtoIds.push(order.order_id)
            }
          }
        } catch (fetchErr: any) {
          console.error(`[Cron Sync] Delhivery fetch error for batch ${i}:`, fetchErr.message)
          continue
        }
      }

      // 6. Atomic database update via transaction
      const now = new Date().toISOString()

      await db.transaction(async (client) => {
        if (shippedIds.length > 0) {
          await client.query("UPDATE orders SET status = 'Shipped' WHERE id = ANY($1) AND status != 'Shipped'", [shippedIds])
          await client.query("UPDATE shipments SET tracking_status = 'In Transit' WHERE order_id = ANY($1)", [shippedIds])
          await client.query("UPDATE orders SET updated_at = $1 WHERE id = ANY($2)", [now, shippedIds])
        }
        if (deliveredIds.length > 0) {
          await client.query("UPDATE orders SET status = 'Delivered', updated_at = $1 WHERE id = ANY($2) AND status != 'Delivered'", [now, deliveredIds])
          await client.query("UPDATE shipments SET tracking_status = 'Delivered' WHERE order_id = ANY($1)", [deliveredIds])
        }
        if (rtoIds.length > 0) {
          await client.query("UPDATE orders SET status = 'RTO', updated_at = $1, is_viewed_exception = false WHERE id = ANY($2) AND status != 'RTO'", [now, rtoIds])
          await client.query("UPDATE shipments SET tracking_status = 'RTO' WHERE order_id = ANY($1)", [rtoIds])
        }
      })
    }

    // 7. Cleanup: Auto-deliver manual shipments older than 6 days
    const cutoffDate = new Date()
    cutoffDate.setDate(cutoffDate.getDate() - 6)
    try {
      const { rows: expiredManual } = await db.query(
        "SELECT order_id FROM shipments WHERE (waybill LIKE 'MANUAL-%' OR courier_partner = 'Manual') AND shipped_at < $1",
        [cutoffDate.toISOString()]
      )
      if (expiredManual && expiredManual.length > 0) {
        const manualIds = expiredManual.map((s: any) => s.order_id)
        await db.transaction(async (client) => {
          await client.query("UPDATE orders SET status = 'Delivered', updated_at = $1 WHERE id = ANY($2) AND status IN ('Shipped', 'Packed')", [new Date().toISOString(), manualIds])
          await client.query("UPDATE shipments SET tracking_status = 'Delivered' WHERE order_id = ANY($1)", [manualIds])
        })
      }
    } catch (manualErr) {
      console.error('[Cron Sync] Manual auto-delivery cleanup failed:', manualErr)
    }

    // 8. Cleanup: Hard delete abandoned Pending orders older than 50 days (Safe Cascading Delete)
    let staleCleaned = 0
    try {
      const fiftyDaysAgo = new Date()
      fiftyDaysAgo.setDate(fiftyDaysAgo.getDate() - 50)
      
      const deleteResult = await db.transaction(async (client) => {
        // 1. Delete associated tracking events
        await client.query(`DELETE FROM shipment_tracking_events WHERE shipment_id IN (SELECT id FROM shipments WHERE order_id IN (SELECT id FROM orders WHERE status = 'Pending' AND created_at < $1))`, [fiftyDaysAgo.toISOString()])
        
        // 2. Delete associated shipments
        await client.query(`DELETE FROM shipments WHERE order_id IN (SELECT id FROM orders WHERE status = 'Pending' AND created_at < $1)`, [fiftyDaysAgo.toISOString()])
        
        // 3. Delete associated order items
        await client.query(`DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE status = 'Pending' AND created_at < $1)`, [fiftyDaysAgo.toISOString()])
        
        // 4. Delete the pending orders themselves
        const staleResult = await client.query(`DELETE FROM orders WHERE status = 'Pending' AND created_at < $1`, [fiftyDaysAgo.toISOString()])
        
        return staleResult
      })
      
      staleCleaned = deleteResult.rowCount || 0
      if (staleCleaned > 0) {
        console.log(`[Cron Sync] Successfully deleted ${staleCleaned} abandoned carts older than 50 days`)
      }
    } catch (staleErr) {
      console.error('[Cron Sync] Stale 50-day cart cleanup failed:', staleErr)
    }

    // 9. Log the cron result
    const result = {
      success: true,
      activeOrders: activeOrders?.length || 0,
      shipped: shippedIds.length,
      delivered: deliveredIds.length,
      rto: rtoIds.length,
      staleCleaned,
    }

    await logCronResult(result, shippedIds.length, deliveredIds.length, rtoIds.length, staleCleaned, startTime)

    console.log(`[Cron Sync] Completed in ${Date.now() - startTime}ms:`, JSON.stringify(result))
    return NextResponse.json(result)
  } catch (err: any) {
    console.error('[Cron Sync] Fatal error:', err)
    const errorResult = { success: false, error: err.message || 'Cron sync failed' }
    try {
      await logCronResult(errorResult, 0, 0, 0, 0, startTime)
    } catch (_) { /* Don't crash if logging fails */ }
    return NextResponse.json(errorResult, { status: 500 })
  }
}

async function logCronResult(
  result: any,
  shippedCount: number,
  deliveredCount: number,
  rtoCount: number,
  staleCleaned: number,
  startTime: number,
) {
  const durationMs = Date.now() - startTime
  try {
    const tableCheck = await db.query(
      "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'cron_sync_log')"
    )
    if (!tableCheck.rows[0]?.exists) return

    await db.query(
      `INSERT INTO cron_sync_log (success, shipped_count, delivered_count, rto_count, stale_cleaned, error, duration_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [result.success, shippedCount, deliveredCount, rtoCount, staleCleaned, result.error || null, durationMs]
    )

    // Keep only last 100 log entries to prevent table bloat
    await db.query(`DELETE FROM cron_sync_log WHERE id NOT IN (SELECT id FROM cron_sync_log ORDER BY ran_at DESC LIMIT 100)`)
  } catch (logErr) {
    console.error('[Cron Sync] Failed to log result:', logErr)
  }
}
