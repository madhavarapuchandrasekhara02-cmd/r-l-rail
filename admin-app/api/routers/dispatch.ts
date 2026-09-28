import { z } from 'zod'
import { createRouter, adminMutation, adminQuery } from '../trpc-middleware'
import { db } from '../lib/db'
import { getPackageDetails } from '../../src/lib/weight'

import { env } from '../../src/lib/env'

// Delhivery config
const DELHIVERY_API_TOKEN = env.DELHIVERY_API_TOKEN
const DELHIVERY_BASE = env.DELHIVERY_BASE_URL
const DELHIVERY_ORIGIN_PINCODE = env.DELHIVERY_ORIGIN_PINCODE
const DELHIVERY_PICKUP_NAME = env.DELHIVERY_PICKUP_LOCATION_NAME
const DELHIVERY_CLIENT_NAME = env.DELHIVERY_CLIENT_NAME

const SELLER_NAME = env.SELLER_NAME
const SELLER_GSTIN = env.SELLER_GSTIN || ''
const SELLER_ADDRESS = env.SELLER_ADDRESS
const SELLER_STATE = env.SELLER_STATE
const RETURN_PHONE = env.RETURN_PHONE

// Sanitize address fields: Delhivery rejects &, #, %, ;, \
function sanitizeForDelhivery(str: string): string {
  if (!str) return ''
  return str.replace(/[&#%;\\]/g, ' ').replace(/\s+/g, ' ').trim()
}

// Smart weight parser & dimension mapping
function calculatePackageDetails(items: any[]) {
  const pkg = getPackageDetails(items)
  return {
    weight: pkg.weight,
    length: pkg.length,
    width: pkg.width,
    height: pkg.height,
    fragile: pkg.fragile,
    description: pkg.description
  }
}

export const dispatchRouter = createRouter({
  generateLabels: adminMutation
    .input(
      z.object({
        orderIds: z.array(z.string().uuid()).min(1).max(100),
      })
    )
    .mutation(async ({ input }) => {
      console.log(`[Dispatch] Starting shipment for ${input.orderIds.length} orders...`)

      // Guard: require real API credentials
      if (!DELHIVERY_API_TOKEN || DELHIVERY_API_TOKEN === 'your-delhivery-api-token') {
        return {
          success: false,
          packages: [],
          errors: [{ reason: 'Delhivery API token is not configured. Please add your DELHIVERY_API_TOKEN to the .env file. You can get your token from the Delhivery Partner Dashboard at https://partners.delhivery.com' }],
        }
      }

      const successfulPackages: any[] = []
      const errors: any[] = []
      const shipmentObjs: any[] = []
      const orderMap: Record<string, any> = {}

      try {
        // 1. Batch-fetch all order details, items, and existing shipments in 3 queries
        const [ordersResult, itemsResult, existingShipmentsResult] = await Promise.all([
          db.query('SELECT * FROM orders WHERE id = ANY($1)', [input.orderIds]),
          db.query('SELECT * FROM order_items WHERE order_id = ANY($1)', [input.orderIds]),
          db.query('SELECT order_id, id, waybill FROM shipments WHERE order_id = ANY($1)', [input.orderIds]),
        ])

        // Index items by order_id
        const itemsByOrderId: Record<string, any[]> = {}
        for (const item of itemsResult.rows) {
          if (!itemsByOrderId[item.order_id]) itemsByOrderId[item.order_id] = []
          itemsByOrderId[item.order_id].push(item)
        }

        // Index existing shipments by order_id
        const shipmentByOrderId: Record<string, any> = {}
        for (const s of existingShipmentsResult.rows) {
          shipmentByOrderId[s.order_id] = s
        }

        // Build order lookup
        const orderById: Record<string, any> = {}
        for (const order of ordersResult.rows) {
          orderById[order.id] = order
        }

        // 2. Process each order ID using in-memory data
        for (const orderId of input.orderIds) {
          const order = orderById[orderId]

          if (!order) {
            errors.push({ orderId, reason: 'Order not found' })
            continue
          }

          order.order_items = itemsByOrderId[orderId] || []

          if (order.status === 'Shipped' || order.status === 'Delivered') {
            errors.push({ orderId, orderNumber: order.order_number, reason: `Order already ${order.status}` })
            continue
          }

          // Check if shipment already exists for this order
          const existingShipment = shipmentByOrderId[orderId]

          if (existingShipment?.waybill && existingShipment.waybill !== 'UNSERVICEABLE') {
            errors.push({ orderId, orderNumber: order.order_number, reason: `Already has waybill: ${existingShipment.waybill}` })
            continue
          }

          if (!order.address || !order.pincode) {
            errors.push({ orderId, orderNumber: order.order_number, reason: 'Address or Pincode is missing' })
            continue
          }

          if (order.pincode.length !== 6 || isNaN(Number(order.pincode))) {
            errors.push({ orderId, orderNumber: order.order_number, reason: `Invalid pincode '${order.pincode}'` })
            continue
          }

          const pkgDetails = calculatePackageDetails(order.order_items || [])

          const paymentMode = 'Pre-paid'

          // Determine primary HSN code based on highest GST rate (to comply with transit tax regulations)
          let primaryItem = order.order_items?.[0]
          if (order.order_items && order.order_items.length > 1) {
            for (const item of order.order_items) {
              if ((item.gst_rate || 0) > (primaryItem?.gst_rate || 0)) {
                primaryItem = item
              }
            }
          }
          const primaryHsn = primaryItem?.hsn_code || '33051090'

          shipmentObjs.push({
            client: DELHIVERY_CLIENT_NAME,
            name: sanitizeForDelhivery(order.customer_name),
            add: sanitizeForDelhivery(order.address),
            city: sanitizeForDelhivery(order.city),
            state: order.state,
            pin: order.pincode,
            country: 'India',
            phone: order.customer_phone,
            payment_mode: paymentMode,
            order: order.order_number,
            products_desc: sanitizeForDelhivery(pkgDetails.description),
            cod_amount: 0,
            total_amount: order.total,
            weight: pkgDetails.weight,
            fragile_shipment: pkgDetails.fragile ? 'true' : 'false',
            seller_inv: order.invoice_number || order.order_number,
            seller_name: SELLER_NAME,
            seller_add: sanitizeForDelhivery(SELLER_ADDRESS),
            seller_gst_tin: SELLER_GSTIN,
            hsn_code: primaryHsn,
            return_name: SELLER_NAME,
            return_add: sanitizeForDelhivery(SELLER_ADDRESS),
            return_pin: DELHIVERY_ORIGIN_PINCODE,
            return_city: 'Visakhapatnam',
            return_state: SELLER_STATE,
            return_phone: RETURN_PHONE,
            address_type: 'home',
          })

          orderMap[order.order_number] = order
        }

        if (shipmentObjs.length === 0) {
          return { success: false, packages: [], errors }
        }

        // 2. Build Delhivery manifestation payload
        const manifestationPayload = {
          shipments: shipmentObjs,
          pickup_location: { name: DELHIVERY_PICKUP_NAME }
        }

        console.log('[Dispatch] Calling Delhivery create shipment API...')

        // 3. Call Delhivery API
        const res = await fetch(
          `${DELHIVERY_BASE}/api/cmu/create.json`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Token ${DELHIVERY_API_TOKEN}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: `format=json&data=${encodeURIComponent(JSON.stringify(manifestationPayload))}`,
          }
        )

        const delhiveryResponse = await res.json()
        console.log('[Dispatch] Delhivery Response:', JSON.stringify(delhiveryResponse, null, 2))

        // 4. Process response packages
        const successfulWaybills: string[] = []
        const dbShipments: any[] = []

        if (delhiveryResponse?.packages) {
          for (const pkg of delhiveryResponse.packages) {
            const correspondingOrder = orderMap[pkg.refnum]
            if (!correspondingOrder) {
              errors.push({ orderNumber: pkg.refnum, reason: 'Order not found in local map' })
              continue
            }

            if (pkg.status === 'Success') {
              const waybill = pkg.waybill
              dbShipments.push({
                order_id: correspondingOrder.id,
                waybill,
                tracking_url: `https://www.delhivery.com/track/package/${waybill}`,
                shipped_at: new Date().toISOString(),
                courier_partner: 'Delhivery'
              })

              successfulWaybills.push(waybill)
              successfulPackages.push({
                orderId: correspondingOrder.id,
                orderNumber: pkg.refnum,
                waybill,
                status: 'Success',
              })
            } else {
              const reason = pkg.remarks || pkg.remark || 'Delhivery rejected this shipment'
              errors.push({
                orderId: correspondingOrder.id,
                orderNumber: pkg.refnum,
                reason,
              })

              // Persist unserviceable state securely in a transaction
              await db.transaction(async (client) => {
                await client.query(
                  'DELETE FROM shipments WHERE order_id = $1',
                  [correspondingOrder.id]
                )
                
                await client.query(
                  'INSERT INTO shipments (order_id, waybill, tracking_status, tracking_url, shipped_at) VALUES ($1, $2, $3, $4, $5)',
                  [
                    correspondingOrder.id,
                    'UNSERVICEABLE',
                    'Pincode not serviceable',
                    null,
                    new Date().toISOString()
                  ]
                )
              })
            }
          }

          // Atomically write shipments and update order statuses in a single transaction
          if (dbShipments.length > 0) {
            console.log(`[Dispatch] Writing ${dbShipments.length} shipments and updating orders atomically...`)
            
            const rpcResult = await db.query(
              'SELECT save_shipments_and_update_status($1::jsonb) as res',
              [JSON.stringify(dbShipments)]
            )
            const rpcRes = rpcResult.rows[0].res

            if (!rpcRes || rpcRes.success === false) {
              const errMsg = rpcRes?.error || 'Unknown transaction error'
              console.error('[Dispatch] save_shipments_and_update_status transactional error:', errMsg)
              
              // Move all successful packages back to errors array since they rolled back
              for (const pkg of dbShipments) {
                // The orderMap is keyed by order_number (refnum), not order_id.
                // However, in dbShipments we only saved order_id. So we need to look it up differently,
                // or simply pass back the waybill/refnum. We can find it from the original successfulPackages list.
                const originalPkg = successfulPackages.find(p => p.orderId === pkg.order_id)
                const orderNumber = originalPkg ? originalPkg.orderNumber : 'Unknown'
                errors.push({
                  orderId: pkg.order_id,
                  orderNumber: orderNumber,
                  reason: `Database transaction rolled back: ${errMsg}`
                })
              }
              successfulPackages.length = 0
              successfulWaybills.length = 0
            } else {
              console.log(`[Dispatch] Database transaction completed. Updated ${rpcRes.updated_count} records.`)
            }
          }
        } else if (delhiveryResponse?.rmk) {
          errors.push({ reason: `Delhivery API error: ${delhiveryResponse.rmk}` })
        }

        return {
          success: successfulPackages.length > 0,
          packages: successfulPackages,
          errors,
          waybills: successfulWaybills,
        }
      } catch (err: any) {
        console.error('[Dispatch] generateLabels error:', err)
        return {
          success: false,
          packages: [],
          errors: [...errors, { reason: err.message || 'System error during shipment creation' }],
          waybills: [],
        }
      }
    }),

  dispatchOrders: adminMutation
    .input(z.object({ orderIds: z.array(z.string().uuid()).min(1).max(500) }))
    .mutation(async ({ input }) => {
      try {
        const result = await db.query(
          "UPDATE orders SET status = 'Shipped', updated_at = $1 WHERE id = ANY($2) AND status = 'Packed' RETURNING id, order_number",
          [new Date().toISOString(), input.orderIds]
        )
        
        return { success: true, updatedCount: result.rows.length, orders: result.rows }
      } catch (err: any) {
        console.error('[Dispatch] dispatchOrders error:', err)
        return { success: false, error: err.message || 'Failed to dispatch orders' }
      }
    }),

  dispatchViaManualCourier: adminMutation
    .input(
      z.object({
        orderId: z.string().uuid(),
        waybill: z.string().trim().max(50).optional(),
        courierPartner: z.string().trim().max(50).default('Manual'),
        trackingUrl: z.string().trim().url().optional().or(z.literal('')),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const { rows: orders } = await db.query(
          'SELECT order_number FROM orders WHERE id = $1',
          [input.orderId]
        )
        const order = orders[0]

        if (!order) throw new Error('Order not found')

        const rawWaybill = input.waybill?.trim()
        const isManualDefault = !rawWaybill || rawWaybill.startsWith('MANUAL-')
        const waybill = isManualDefault ? (rawWaybill || `MANUAL-${order.order_number}`) : rawWaybill

        // DTDC tracking integration: if tracking number provided, set courier to DTDC with official tracking URL
        const courierPartner = isManualDefault ? (input.courierPartner || 'Manual') : 'DTDC'
        const trackingUrl = isManualDefault ? (input.trackingUrl || null) : 'https://www.dtdc.com/track-your-shipment/'

        await db.transaction(async (client) => {
          // 1. Delete any temporary unserviceable tagging shipments
          await client.query(
            "DELETE FROM shipments WHERE order_id = $1 AND waybill = 'UNSERVICEABLE'",
            [input.orderId]
          )

          // 2. Insert DTDC/Manual courier shipment record
          await client.query(
            'INSERT INTO shipments (order_id, waybill, tracking_status, tracking_url, courier_partner, shipped_at) VALUES ($1, $2, $3, $4, $5, $6)',
            [
              input.orderId,
              waybill,
              'Shipped',
              trackingUrl,
              courierPartner,
              new Date().toISOString()
            ]
          )

          // 3. Update order status directly to Shipped (In Transit)
          await client.query(
            'UPDATE orders SET status = $1, updated_at = $2 WHERE id = $3',
            ['Shipped', new Date().toISOString(), input.orderId]
          )
        })

        return { success: true, waybill }
      } catch (err: any) {
        console.error('[Dispatch] dispatchViaManualCourier error:', err)
        return { success: false, error: err.message || 'Failed to dispatch via manual courier' }
      }
    }),

  getPackslipUrl: adminMutation
    .input(z.object({ waybills: z.array(z.string().trim().max(50)).min(1).max(100) }))
    .mutation(async ({ input }) => {
      if (!DELHIVERY_API_TOKEN || DELHIVERY_API_TOKEN === 'your-delhivery-api-token') {
        return { success: false, error: 'Delhivery API token not configured' }
      }

      const url = `${DELHIVERY_BASE}/api/p/packing_slip?wbns=${input.waybills.join(',')}&pdf=true`
      return {
        success: true,
        url,
      }
    }),

  getRecentShipments: adminQuery.query(async () => {

    // Background simulation: mark manual shipments older than 6 days as Delivered
    try {
      const cutoffDate = new Date()
      cutoffDate.setDate(cutoffDate.getDate() - 6)

      const { rows: expiredShipments } = await db.query(
        "SELECT order_id FROM shipments WHERE (waybill LIKE 'MANUAL-%' OR courier_partner = 'Manual') AND shipped_at < $1",
        [cutoffDate.toISOString()]
      )

      if (expiredShipments && expiredShipments.length > 0) {
        const orderIdsToDeliver = expiredShipments.map(s => s.order_id)
        await db.transaction(async (client) => {
          await client.query(
            "UPDATE orders SET status = 'Delivered', updated_at = $1 WHERE id = ANY($2) AND status IN ('Shipped', 'Packed')",
            [new Date().toISOString(), orderIdsToDeliver]
          )
          await client.query(
            "UPDATE shipments SET tracking_status = 'Delivered' WHERE order_id = ANY($1)",
            [orderIdsToDeliver]
          )
        })
      }
    } catch (simulationErr) {
      console.error('[Dispatch] Auto-delivery simulation failed:', simulationErr)
    }

    const { rows: shipments } = await db.query(`
      SELECT 
        s.*,
        o.order_number,
        o.customer_name,
        o.customer_phone,
        o.pickup_date,
        o.pickup_time
      FROM shipments s
      LEFT JOIN orders o ON s.order_id = o.id
      ORDER BY s.created_at DESC
      LIMIT 1000
    `)

    return shipments || []
  }),

  getWaybills: adminMutation
    .input(z.object({ orderIds: z.array(z.string().uuid()).max(100).optional() }))
    .mutation(async ({ input }) => {
      let queryStr = "SELECT waybill FROM shipments WHERE waybill IS NOT NULL AND waybill != 'UNSERVICEABLE' AND waybill NOT LIKE 'MANUAL-%' AND (courier_partner IS NULL OR courier_partner = 'Delhivery' OR courier_partner = '')"
      const params: any[] = []

      if (input.orderIds && input.orderIds.length > 0) {
        queryStr += " AND order_id = ANY($1)"
        params.push(input.orderIds)
      } else {
        queryStr += " ORDER BY created_at DESC LIMIT 20"
      }

      const { rows } = await db.query(queryStr, params)
      return (rows || []).map(s => s.waybill).filter(Boolean) as string[]
    }),

  markOrderDelivered: adminMutation
    .input(z.object({ orderId: z.string().uuid() }))
    .mutation(async ({ input }) => {
      try {
        const now = new Date().toISOString()
        // Update both tables atomically so they stay in sync
        await db.transaction(async (client) => {
          await client.query(
            "UPDATE orders SET status = 'Delivered', updated_at = $1 WHERE id = $2",
            [now, input.orderId]
          )
          await client.query(
            "UPDATE shipments SET tracking_status = 'Delivered' WHERE order_id = $1",
            [input.orderId]
          )
        })
        return { success: true }
      } catch (err: any) {
        console.error('[Dispatch] markOrderDelivered error:', err)
        return { success: false, error: err.message || 'Failed to mark order as delivered' }
      }
    }),

  reshipOrder: adminMutation
    .input(z.object({ orderId: z.string().uuid() }))
    .mutation(async ({ input }) => {
      try {
        // 1. Fetch current order
        const { rows } = await db.query(
          'SELECT id, status, order_number FROM orders WHERE id = $1',
          [input.orderId]
        )
        if (rows.length === 0) {
          return { success: false, error: 'Order not found' }
        }

        const order = rows[0]

        // 2. Only allow reship from Cancelled or RTO
        if (order.status !== 'Cancelled' && order.status !== 'RTO') {
          return {
            success: false,
            error: `Cannot reship order in "${order.status}" status. Only Cancelled or RTO orders can be reshipped.`
          }
        }

        // 3. Atomic cleanup: delete old shipment + reset order status in single transaction
        await db.transaction(async (client) => {
          // a) Delete old shipment — removes waybill blocker for generateLabels
          await client.query('DELETE FROM shipments WHERE order_id = $1', [input.orderId])

          // b) Reset order to Paid with pickup_date/time cleared (so checkbox is not disabled)
          await client.query(
            'UPDATE orders SET status = $1, pickup_date = NULL, pickup_time = NULL, is_viewed_exception = false, updated_at = $2 WHERE id = $3',
            ['Paid', new Date().toISOString(), input.orderId]
          )
        })

        console.log(`[Dispatch] Order ${order.order_number} reshipped: status reset to Paid, old shipment deleted`)
        return { success: true, orderNumber: order.order_number }
      } catch (err: any) {
        console.error('[Dispatch] reshipOrder error:', err)
        return { success: false, error: err.message || 'Failed to reship order' }
      }
    }),

  schedulePickup: adminMutation
    .input(
      z.object({
        expectedPackageCount: z.number().min(1).max(10000),
        pickupDate: z.string().trim().max(50),
        pickupTime: z.string().trim().max(50),
        orderIds: z.array(z.string().uuid()).optional().default([]),
      })
    )
    .mutation(async ({ input }) => {
      // Always use the registered warehouse name from env — never trust frontend input
      const pickupLocation = DELHIVERY_PICKUP_NAME || 'Rootsandleaves'
      console.log('[Dispatch] Scheduling pickup:', { ...input, pickupLocation })

      if (!DELHIVERY_API_TOKEN || DELHIVERY_API_TOKEN === 'your-delhivery-api-token') {
        return {
          success: false,
          error: 'Delhivery API token not configured. Add DELHIVERY_API_TOKEN to your .env file.',
        }
      }

      try {
        const res = await fetch(
          `${DELHIVERY_BASE}/fm/request/new/`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Token ${DELHIVERY_API_TOKEN}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              pickup_time: input.pickupTime,
              pickup_date: input.pickupDate,
              pickup_location: pickupLocation,
              expected_package_count: input.expectedPackageCount,
            }),
          }
        )

        if (!res.ok) {
          const errorText = await res.text().catch(() => 'Unknown error')
          console.error(`[Dispatch] Delhivery pickup API returned ${res.status}:`, errorText)
          
          let userError = `Delhivery pickup API error (${res.status})`
          try {
            const parsed = JSON.parse(errorText)
            if (parsed.prepaid) userError = `Delhivery: ${parsed.prepaid}`
            else if (parsed.error) userError = `Delhivery: ${Array.isArray(parsed.error) ? parsed.error[0] : parsed.error}`
            else if (parsed.message) userError = `Delhivery: ${parsed.message}`
            else {
              const firstVal = Object.values(parsed)[0]
              if (typeof firstVal === 'string') userError = `Delhivery: ${firstVal}`
              else if (Array.isArray(firstVal) && typeof firstVal[0] === 'string') userError = `Delhivery: ${firstVal[0]}`
            }
          } catch (e) {
            if (errorText && errorText.length < 100 && !errorText.includes('<html')) {
              userError = `Delhivery: ${errorText}`
            }
          }
          
          return { success: false, error: userError }
        }
        const pickupRes = await res.json()
        console.log('[Dispatch] Pickup response:', JSON.stringify(pickupRes, null, 2))

        // Stamp pickup date/time into database (safe: migration guaranteed above)
        if (input.orderIds.length > 0) {
          try {
            // Convert to human-readable format for frontend display
            const [year, month, day] = input.pickupDate.split('-')
            const displayDate = `${day}/${month}/${year}`
            const hour = parseInt(input.pickupTime.split(':')[0])
            const displayTime = hour >= 12 
              ? `${hour === 12 ? 12 : hour - 12}:00 PM` 
              : `${hour}:00 AM`
            await db.query(
              "UPDATE orders SET pickup_date = $1, pickup_time = $2 WHERE id = ANY($3)",
              [displayDate, displayTime, input.orderIds]
            )
          } catch (dbErr: any) {
            // Log but don't fail — Delhivery pickup was already scheduled successfully
            console.error('[Dispatch] Failed to stamp pickup date in DB:', dbErr.message)
          }
        }

        return { success: true, data: pickupRes }
      } catch (err: any) {
        console.error('[Dispatch] schedulePickup error:', err)
        return { success: false, error: err.message || 'Failed to schedule pickup' }
      }
    }),

  syncDelhiveryTracking: adminMutation
    .mutation(async () => {
      try {
        if (!DELHIVERY_API_TOKEN || DELHIVERY_API_TOKEN === 'your-delhivery-api-token') {
          return { success: false, hasChanges: false, error: 'Delhivery API token not configured' }
        }

        // 1. Fetch up to 200 oldest active Delhivery orders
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

        if (!activeOrders || activeOrders.length === 0) {
          return { success: true, hasChanges: false }
        }

        // 2. Chunk into batches of 50
        const chunkSize = 50
        const shippedIds: string[] = []
        const deliveredIds: string[] = []
        const rtoIds: string[] = []
        const cancelledIds: string[] = []

        for (let i = 0; i < activeOrders.length; i += chunkSize) {
          const chunk = activeOrders.slice(i, i + chunkSize)
          const waybills = chunk.map(o => o.waybill).join(',')
          
          const url = `${DELHIVERY_BASE}/api/v1/packages/json/?waybill=${waybills}`
          const res = await fetch(url, {
            headers: { 'Authorization': `Token ${DELHIVERY_API_TOKEN}` }
          })
          
          if (!res.ok) {
            console.error(`[Dispatch] Delhivery tracking API returned ${res.status}`)
            continue
          }
          const data = await res.json()
          if (!data || !data.ShipmentData) continue

          // 3. Parse Response
          for (const item of data.ShipmentData) {
            const awb = item.Shipment.AWB
            const status = item.Shipment.Status.Status.toUpperCase()
            
            // Find the original order ID
            const order = chunk.find(o => o.waybill === awb)
            if (!order) continue

            if (['DELIVERED'].includes(status)) {
              deliveredIds.push(order.order_id)
            } else if (['DISPATCHED', 'IN TRANSIT', 'PENDING'].includes(status)) {
              shippedIds.push(order.order_id)
            } else if (status.includes('RTO') || status.includes('RETURN')) {
              rtoIds.push(order.order_id)
            } else if (status.includes('CANCEL')) {
              cancelledIds.push(order.order_id)
            }
          }
        }

        // 4. Multi-SQL Array Update atomically via transaction
        let hasChanges = false
        const now = new Date().toISOString()
        
        await db.transaction(async (client) => {
          if (shippedIds.length > 0) {
            // Update order status only if it isn't already Shipped
            await client.query("UPDATE orders SET status = 'Shipped' WHERE id = ANY($1) AND status != 'Shipped'", [shippedIds])
            // Update shipment tracking status
            await client.query("UPDATE shipments SET tracking_status = 'In Transit' WHERE order_id = ANY($1)", [shippedIds])
            // Always update order updated_at so it doesn't get stuck in the oldest 100 loop
            await client.query("UPDATE orders SET updated_at = $1 WHERE id = ANY($2)", [now, shippedIds])
            hasChanges = true
          }
          if (deliveredIds.length > 0) {
            await client.query("UPDATE orders SET status = 'Delivered', updated_at = $1 WHERE id = ANY($2) AND status != 'Delivered'", [now, deliveredIds])
            await client.query("UPDATE shipments SET tracking_status = 'Delivered' WHERE order_id = ANY($1)", [deliveredIds])
            hasChanges = true
          }
          if (rtoIds.length > 0) {
            await client.query("UPDATE orders SET status = 'RTO', updated_at = $1, is_viewed_exception = false WHERE id = ANY($2) AND status != 'RTO'", [now, rtoIds])
            await client.query("UPDATE shipments SET tracking_status = 'RTO' WHERE order_id = ANY($1)", [rtoIds])
            hasChanges = true
          }
          if (cancelledIds.length > 0) {
            await client.query("UPDATE orders SET status = 'Cancelled', updated_at = $1, is_viewed_exception = false WHERE id = ANY($2) AND status NOT IN ('Delivered','Cancelled')", [now, cancelledIds])
            await client.query("UPDATE shipments SET tracking_status = 'Cancelled' WHERE order_id = ANY($1)", [cancelledIds])
            hasChanges = true
          }
        })

        return { success: true, hasChanges }
      } catch (err: any) {
        console.error('[Dispatch] syncDelhiveryTracking error:', err)
        return { success: false, hasChanges: false, error: 'Delhivery sync failed' }
      }
    }),

  getCronSyncStatus: adminQuery.query(async () => {
    try {
      // Check if cron_sync_log table exists first
      const tableCheck = await db.query(
        "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'cron_sync_log')"
      )
      if (!tableCheck.rows[0]?.exists) {
        return { configured: false, lastSync: null }
      }

      const { rows } = await db.query(
        'SELECT * FROM cron_sync_log ORDER BY ran_at DESC LIMIT 1'
      )
      if (rows.length === 0) {
        return { configured: true, lastSync: null }
      }
      return { configured: true, lastSync: rows[0] }
    } catch (err: any) {
      return { configured: false, lastSync: null, error: err.message }
    }
  }),
})
