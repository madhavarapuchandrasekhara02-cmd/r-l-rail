/**
 * Shared weight calculation utility — Single source of truth
 * 
 * Used by: dispatch API, label pages, AdminDispatch, AdminOrders, store.ts
 * 
 * Weights represent: product + container/bottle + standard packaging material
 * All values in grams.
 */

// Weight map: variant label → packed weight in grams (product + container)
const WEIGHT_MAP: Record<string, number> = {
  '50ml': 70,    '50g': 70,     // + 50g packaging = 120g total
  '100ml': 110,  '100g': 110,   // + 50g packaging = 160g total (Natural Bath Powder)
  '150ml': 180,  '150g': 180,   // + 50g packaging = 230g total
  '200ml': 300,  '200g': 300,   // + 50g packaging = 350g total (200ml Shampoo)
  '250ml': 370,  '250g': 370,   // + 50g packaging = 420g total
  '300ml': 450,  '300g': 450,   // + 50g packaging = 500g total
  '350ml': 510,  '350g': 510,   // + 50g packaging = 560g total
  '400ml': 600,  '400g': 600,   // + 50g packaging = 650g total (400ml Shampoo)
  '500ml': 750,  '500g': 750,   // + 50g packaging = 800g total
  '1kg': 1350,   '1000g': 1350, // + 50g packaging = 1400g total (1.4 kg)
  '1l': 1350,    '1000ml': 1350,
}

/** Tare weight for packing box/bubble wrap in grams */
export const TARE_WEIGHT = 50

/** Default item weight if we can't parse the variant label */
export const DEFAULT_ITEM_WEIGHT = 300

/**
 * Get packed weight for a single item (product + container) in grams.
 * Parses the variant label string (e.g., "100ml", "250g", "500ml Combo")
 */
export function getPackedWeight(variantLabel: string): number {
  if (!variantLabel) return DEFAULT_ITEM_WEIGHT

  const lower = variantLabel.toLowerCase().trim()
  // Normalize spacing between digits and units (e.g. "100 g" -> "100g", "200 ml" -> "200ml")
  const normalized = lower.replace(/(\d+(?:\.\d+)?)\s+(g|ml|kg|l)\b/g, '$1$2')

  // 1. Try direct lookup first, sorting by key length descending to prevent partial matches
  const sortedEntries = Object.entries(WEIGHT_MAP).sort((a, b) => b[0].length - a[0].length)
  for (const [key, weight] of sortedEntries) {
    if (normalized.includes(key)) return weight
  }

  // 2. Proportional fallback guard for unlisted sizes (e.g. 1.25kg, 750ml)
  const match = lower.match(/(\d+(?:\.\d+)?)\s*(g|ml|kg|l)\b/)
  if (match) {
    let value = parseFloat(match[1])
    const unit = match[2]
    if (unit === 'kg' || unit === 'l') value *= 1000
    return Math.round(value * 1.5)
  }

  // 3. Combo/kit detection
  if (lower.includes('combo') || lower.includes('kit') || lower.includes('set')) {
    return 800
  }

  return DEFAULT_ITEM_WEIGHT
}

/**
 * Detect if product is fragile (glass bottles, liquids, oils)
 */
export function isFragile(productName: string): boolean {
  const lower = (productName || '').toLowerCase()
  return (
    lower.includes('glass') ||
    lower.includes('liquid') ||
    lower.includes('oil') ||
    lower.includes('shampoo') ||
    lower.includes('rosewater') ||
    lower.includes('serum') ||
    lower.includes('toner')
  )
}

type OrderItem = {
  product_name?: string
  variant_label?: string
  quantity?: number
  hsn_code?: string
}

type PackageDetails = {
  weight: number       // total weight in grams (including tare)
  length: number       // cm
  width: number        // cm
  height: number       // cm
  fragile: boolean
  description: string
  itemCount: number
}

/**
 * Calculate full package details for an array of order items.
 * Returns total weight (with tare), dimensions, fragile flag, and description.
 */
export function getPackageDetails(items: OrderItem[]): PackageDetails {
  let totalWeight = 0
  let fragile = false
  let itemCount = 0
  const descriptions: string[] = []

  for (const item of items) {
    const qty = item.quantity || 1
    const name = item.product_name || 'Ayurvedic Product'
    const variant = item.variant_label || ''

    const itemWeight = getPackedWeight(variant)
    totalWeight += itemWeight * qty
    itemCount += qty

    if (isFragile(name)) {
      fragile = true
    }

    descriptions.push(`${name} (${variant}) x${qty}`)
  }

  // Add tare weight for packing box
  totalWeight += TARE_WEIGHT

  // Determine box dimensions based on total weight
  let length = 15, width = 10, height = 5
  if (totalWeight > 1000) { length = 30; width = 20; height = 15 }
  else if (totalWeight > 500) { length = 20; width = 15; height = 10 }

  return {
    weight: totalWeight,
    length,
    width,
    height,
    fragile,
    description: descriptions.join(', ').substring(0, 250),
    itemCount
  }
}
