-- This file defines the database schema.
-- Run this manually or via the `db:init` script.

-- This defines the ENUM type for the order_type column
CREATE TYPE order_type_enum AS ENUM ('market', 'limit', 'sniper');

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY,
  
  -- === THIS IS THE FIX ===
  -- These columns were missing, causing the '42703' error
  user_id VARCHAR(100) NOT NULL,
  order_type order_type_enum NOT NULL,
  -- === END OF FIX ===
  
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  token_in VARCHAR(50) NOT NULL,
  token_out VARCHAR(50) NOT NULL,
  amount_in NUMERIC(20, 8) NOT NULL,
  
  best_quote_dex VARCHAR(20),
  executed_price NUMERIC(20, 8),
  tx_hash VARCHAR(100) UNIQUE,
  
  error_message TEXT,
  
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for querying by status
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);

-- Index for querying by user
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders (user_id);

-- Function to automatically update `updated_at` timestamp
CREATE OR REPLACE FUNCTION trigger_set_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to apply the function
DO
$$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'set_timestamp' AND tgrelid = 'orders'::regclass
  ) THEN
    CREATE TRIGGER set_timestamp
    BEFORE UPDATE ON orders
    FOR EACH ROW
    EXECUTE PROCEDURE trigger_set_timestamp();
  END IF;
END
$$;