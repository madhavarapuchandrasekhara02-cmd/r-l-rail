import { NextResponse } from 'next/server'
import { db } from '../../../../api/lib/db'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const orderNumber = searchParams.get('order') || 'RAL-2'
  const statusToSimulate = searchParams.get('status') || 'In Transit'

  try {
    const orderRes = await db.query("SELECT id FROM orders WHERE order_number = $1", [orderNumber])
    if (orderRes.rows.length === 0) return NextResponse.json({ error: `Order ${orderNumber} not found` }, { status: 404 })
    const orderId = orderRes.rows[0].id

    const shipmentRes = await db.query("SELECT id FROM shipments WHERE order_id = $1", [orderId])
    if (shipmentRes.rows.length === 0) return NextResponse.json({ error: `Shipment for ${orderNumber} not found` }, { status: 404 })
    const shipmentId = shipmentRes.rows[0].id
    
    await db.transaction(async (client) => {
      await client.query(
        "UPDATE shipments SET tracking_status = $1 WHERE id = $2",
        [statusToSimulate, shipmentId]
      )

      if (statusToSimulate === 'Delivered') {
        await client.query(
          "UPDATE orders SET status = 'Delivered', updated_at = $1 WHERE id = $2",
          [new Date().toISOString(), orderId]
        )
      } else if (statusToSimulate === 'In Transit') {
        await client.query(
          "UPDATE orders SET status = 'Shipped', updated_at = $1 WHERE id = $2",
          [new Date().toISOString(), orderId]
        )
      }
    })

    return NextResponse.json({ success: true, message: `Successfully simulated ${statusToSimulate} for ${orderNumber}` })
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 })
  }
}
