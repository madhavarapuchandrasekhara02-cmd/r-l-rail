-- Migration: Add out-of-stock toggle to products table
-- Run this on your production PostgreSQL database (Hostinger VPS)
-- Non-destructive: existing products default to FALSE (in stock)

ALTER TABLE products ADD COLUMN IF NOT EXISTS is_out_of_stock BOOLEAN NOT NULL DEFAULT FALSE;
