CREATE TABLE IF NOT EXISTS review_orders (
 id UUID PRIMARY KEY,
 user_id BIGINT NOT NULL UNIQUE REFERENCES users(id),
 role VARCHAR(100) NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','delivered')),
 created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE review_orders ADD COLUMN IF NOT EXISTS submitted_ref text;
ALTER TABLE review_orders ADD COLUMN IF NOT EXISTS verified_ref text UNIQUE;
ALTER TABLE review_orders ADD COLUMN IF NOT EXISTS verified_at timestamptz;
ALTER TABLE review_orders ADD COLUMN IF NOT EXISTS verified_by bigint;
ALTER TABLE review_orders ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
ALTER TABLE review_orders DROP CONSTRAINT IF EXISTS review_orders_user_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS review_scope ON review_orders(user_id,demo);

ALTER TABLE review_orders ADD COLUMN IF NOT EXISTS amount_pkr INTEGER NOT NULL DEFAULT 299 CHECK (amount_pkr IN (49,299));
