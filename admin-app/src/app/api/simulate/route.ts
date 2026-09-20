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

    const shipmentRes = await db.query("SELECT id, status_history FROM shipments WHERE order_id = $1", [orderId])
    if (shipmentRes.rows.length === 0) return NextResponse.json({ error: `Shipment for ${orderNumber} not found` }, { status: 404 })
    const shipmentId = shipmentRes.rows[0].id
    
    let history = shipmentRes.rows[0].status_history || []
    if (typeof history === 'string') history = JSON.parse(history)
    if (!Array.isArray(history)) history = []

    const mockScan = {
      ScanDateTime: new Date().toISOString(),
      ScanType: statusToSimulate === 'Delivered' ? 'DL' : 'UD',
      Scan: statusToSimulate,
      StatusDateTime: new Date().toISOString(),
      ScannedLocation: 'Testing Hub, IN',
      Instructions: `Simulated scan: ${statusToSimulate}`
    }

    history.push(mockScan)

    await db.transaction(async (client) => {
      await client.query(
        "UPDATE shipments SET tracking_status = $1, status_history = $2 WHERE id = $3",
        [statusToSimulate, JSON.stringify(history), shipmentId]
      )

      if (statusToSimulate === 'Delivered') {
        await client.query(
          "UPDATE orders SET status = 'Delivered', updated_at = $1 WHERE id = $2",
          [new Date().toISOString(), orderId]
        )
      }
    })

    return NextResponse.json({ success: true, message: `Successfully simulated ${statusToSimulate} for ${orderNumber}` })
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 })
  }
}
