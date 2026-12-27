-- Claim fencing is a draft ledger feature, not a process-level leader lock.
ALTER TABLE worker_control_requests ADD COLUMN claim_token uuid;
ALTER TABLE worker_control_requests ADD CONSTRAINT worker_control_claim_shape CHECK ((status = 'CLAIMED' AND claim_token IS NOT NULL) OR (status <> 'CLAIMED' AND claim_token IS NULL));
