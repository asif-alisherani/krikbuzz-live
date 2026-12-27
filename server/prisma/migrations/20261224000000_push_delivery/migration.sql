CREATE TABLE push_deliveries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 event_id uuid NOT NULL REFERENCES outbox_events(id) ON DELETE CASCADE,
 subscription_id uuid NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts>=0),
 available_at timestamptz NOT NULL DEFAULT now(),
 claimed_until timestamptz,
 claim_token uuid,
 delivered_at timestamptz,
 failed_at timestamptz,
 last_error_code text,
 UNIQUE(event_id,subscription_id)
);
CREATE INDEX ix_push_deliveries_pending ON push_deliveries(available_at,id) WHERE delivered_at IS NULL AND failed_at IS NULL;
