import { z } from 'zod'
import { createRouter, publicQuery, publicMutation } from '../trpc-middleware'
import { db } from '../lib/db'
import crypto from 'crypto'

import { env } from '../../src/lib/env'

// Razorpay Config
const RAZORPAY_KEY_ID = env.NEXT_PUBLIC_RAZORPAY_KEY_ID
const RAZORPAY_KEY_SECRET = env.RAZORPAY_KEY_SECRET

async function createRazorpayOrder(amount: number, receiptId: string) {
  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64')
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Basic ${auth}`
    },
    body: JSON.stringify({
      amount: amount, // in paise
      currency: 'INR',
      receipt: receiptId
    })
  })
  const data = await res.json()
  if (!res.ok) {
    throw new Error(data.error?.description || 'Failed to create Razorpay order')
  }
  return data
}

function verifyRazorpaySignature(orderId: string, paymentId: string, signature: string): boolean {
  const generated = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(orderId + '|' + paymentId)
    .digest('hex')
  try {
    return crypto.timingSafeEqual(Buffer.from(generated, 'utf-8'), Buffer.from(signature, 'utf-8'))
  } catch {
    return false // lengths differ
  }
}

export const paymentRouter = createRouter({
  initiate: publicMutation
    .input(
      z.object({
        orderId: z.string(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
          throw new Error('Razorpay credentials are not configured. Set NEXT_PUBLIC_RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env')
        }
        console.log(`[Razorpay initiate] Starting secure price calculation for Order ID: ${input.orderId}`)

        // 1. Fetch the order via a locked transaction to prevent concurrent double-clicks
        let dbOrder: any
        let itemsResult: any
        
        await db.transaction(async (client) => {
          const orderResult = await client.query(
            'SELECT * FROM orders WHERE id = $1 FOR UPDATE',
            [input.orderId]
          )

          if (orderResult.rows.length === 0) {
            throw new Error('Order not found in database')
          }
          dbOrder = orderResult.rows[0]

          // Fetch associated order items
          itemsResult = await client.query(
            'SELECT * FROM order_items WHERE order_id = $1',
            [input.orderId]
          )
          
          dbOrder.order_items = itemsResult.rows

          if (dbOrder.status !== 'Pending') {
            console.warn(`[Razorpay initiate] Blocked: Order status is '${dbOrder.status}', expected 'Pending'. Order ID: ${input.orderId}`)
            throw new Error('Payment can only be initiated for orders in Pending status')
          }

          // 2. Recalculate the sum of items + delivery charge securely on backend
          let itemTotal = 0
          for (const item of dbOrder.order_items || []) {
            itemTotal += Number(item.price) * Number(item.quantity)
          }

          const deliveryCharge = Number(dbOrder.delivery_charge || 0)
          const calculatedTotal = itemTotal + deliveryCharge
          const amountInPaise = Math.round(calculatedTotal * 100)

          console.log('[Razorpay initiate] Calculated secure backend values:', {
            orderNumber: dbOrder.order_number,
            itemTotalINR: itemTotal,
            deliveryChargeINR: deliveryCharge,
            calculatedTotalINR: calculatedTotal,
            amountInPaise,
          })

          // 3. Print out exact payload being sent to Razorpay API
          console.log(`[Razorpay] Creating order for ${dbOrder.order_number}, amount: ${amountInPaise} paise`)

          const order = await createRazorpayOrder(amountInPaise, dbOrder.id)
          console.log(`[Razorpay] Order created: ${order.id}, amount: ${order.amount}`)

          // 4. Update the order total and the razorpay order reference in Database
          await client.query(
            'UPDATE orders SET total = $1, payment_method = $2, razorpay_order_id = $3, updated_at = $4 WHERE id = $5',
            [calculatedTotal, 'Razorpay', order.id, new Date().toISOString(), input.orderId]
          )
          
          dbOrder.razorpay_order_id = order.id
          dbOrder.razorpay_amount = order.amount
          dbOrder.razorpay_currency = order.currency
        })

        return {
          success: true,
          razorpayOrderId: dbOrder.razorpay_order_id,
          amount: dbOrder.razorpay_amount,
          currency: dbOrder.razorpay_currency,
          key: RAZORPAY_KEY_ID,
        }

      } catch (error: any) {
        console.error('Razorpay initiation error:', error)
        return {
          success: false,
          error: error.message || 'Payment initiation failed',
        }
      }
    }),

  verifyPayment: publicMutation
    .input(
      z.object({
        orderId: z.string(),
        razorpayOrderId: z.string(),
        razorpayPaymentId: z.string(),
        razorpaySignature: z.string(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        console.log(`[Razorpay verifyPayment] Verifying signature for Order ID: ${input.orderId}, Payment ID: ${input.razorpayPaymentId}`)

        const isValid = verifyRazorpaySignature(
          input.razorpayOrderId,
          input.razorpayPaymentId,
          input.razorpaySignature
        )

        if (!isValid) {
          console.warn('[Razorpay verifyPayment] Cryptographic signature check failed!')
          return {
            success: false,
            error: 'HMAC signature verification failed. Transaction might be tampered.',
          }
        }

        // Concurrency Guard Check: Check if order status is already Paid/Shipped/Delivered to prevent double-writes under load
        const orderResult = await db.query(
          'SELECT status, razorpay_order_id FROM orders WHERE id = $1',
          [input.orderId]
        )

        if (orderResult.rows.length === 0) {
          throw new Error('Order not found in database')
        }
        const dbOrder = orderResult.rows[0]

        if (dbOrder.status === 'Paid' || dbOrder.status === 'Shipped' || dbOrder.status === 'Delivered') {
          console.log(`[Razorpay verifyPayment] Order ${input.orderId} already in status '${dbOrder.status}'. Skipping redundant state update.`)
          return { success: true }
        }

        // Cryptographic Order Association Assert (Bypass Mitigation)
        if (dbOrder.razorpay_order_id !== input.razorpayOrderId) {
          console.warn('[Razorpay verifyPayment] Order substitution attempt detected!')
          return {
            success: false,
            error: 'Transaction mismatch: payment details do not match the target order.'
          }
        }

        // Update order status to Paid securely (Atomic status lock check)
        const updateResult = await db.query(
          "UPDATE orders SET status = $1, razorpay_payment_id = $2, updated_at = $3 WHERE id = $4 AND status = 'Pending'",
          ['Paid', input.razorpayPaymentId, new Date().toISOString(), input.orderId]
        )

        if (updateResult.rowCount === 0) {
          console.log(`[Razorpay verifyPayment] Order ${input.orderId} was already marked as Paid. Skipping duplicate update.`)
          return { success: true }
        }

        console.log(`[Razorpay verifyPayment] Order ${input.orderId} successfully transitioned to Paid status.`)

        return { success: true }
      } catch (error: any) {
        console.error('Razorpay verification error:', error)
        return {
          success: false,
          error: error.message || 'Payment verification failed',
        }
      }
    }),
})
