import { z } from 'zod'
import { createRouter, adminQuery, adminMutation } from '../trpc-middleware'
import { db } from '../lib/db'

export const settingsRouter = createRouter({
  getDeliveryCharge: adminQuery.query(async () => {
    try {
      const result = await db.query(
        "SELECT value FROM site_settings WHERE key = 'delivery_charge_other_states'"
      )
      return {
        success: true,
        amount: parseInt(result.rows[0]?.value || '30', 10),
        freeStates: ['Andhra Pradesh', 'Telangana']
      }
    } catch {
      return { success: true, amount: 30, freeStates: ['Andhra Pradesh', 'Telangana'] }
    }
  }),

  updateDeliveryCharge: adminMutation
    .input(z.object({ amount: z.number().min(0).max(500) }))
    .mutation(async ({ input }) => {
      try {
        await db.query(
          `INSERT INTO site_settings (key, value, updated_at)
           VALUES ('delivery_charge_other_states', $1, now())
           ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
          [input.amount.toString()]
        )
        return { success: true }
      } catch (err: any) {
        console.error('[Settings] Failed to update delivery charge:', err)
        return { success: false, error: err.message || 'Failed to save setting' }
      }
    }),
})
