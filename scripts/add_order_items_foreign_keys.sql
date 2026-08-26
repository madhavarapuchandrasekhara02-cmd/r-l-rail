-- Roots & Leaves Database Migration: Safe Foreign Keys for order_items
-- Run this in your database SQL Editor to securely links items to the catalog.

-- 1. SANITIZE INVALID UUID TEXT STRINGS
-- If any legacy records contain non-UUID text values, set them to NULL to prevent cast errors.
UPDATE order_items 
SET product_id = NULL 
WHERE product_id IS NOT NULL 
  AND product_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

UPDATE order_items 
SET variant_id = NULL 
WHERE variant_id IS NOT NULL 
  AND variant_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

-- 2. ALTER COLUMN TYPES TO UUID AND ALLOW NULL
ALTER TABLE order_items 
  ALTER COLUMN product_id TYPE uuid USING product_id::uuid,
  ALTER COLUMN product_id DROP NOT NULL,
  ALTER COLUMN variant_id TYPE uuid USING variant_id::uuid,
  ALTER COLUMN variant_id DROP NOT NULL;

-- 3. SANITIZE ORPHANED LINKS
-- Set IDs to NULL if the referenced product or variant has already been deleted in the past.
UPDATE order_items 
SET product_id = NULL 
WHERE product_id IS NOT NULL 
  AND product_id NOT IN (SELECT id FROM products);

UPDATE order_items 
SET variant_id = NULL 
WHERE variant_id IS NOT NULL 
  AND variant_id NOT IN (SELECT id FROM product_variants);

-- 4. ADD FOREIGN KEY CONSTRAINTS WITH ON DELETE SET NULL
-- Safe to apply now since all orphaned and invalid records have been neutralized.
ALTER TABLE order_items
  DROP CONSTRAINT IF EXISTS fk_order_items_product_id,
  DROP CONSTRAINT IF EXISTS fk_order_items_variant_id;

ALTER TABLE order_items
  ADD CONSTRAINT fk_order_items_product_id FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_order_items_variant_id FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL;
