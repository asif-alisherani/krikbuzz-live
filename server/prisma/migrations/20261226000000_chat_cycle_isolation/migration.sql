-- Preserve legacy messages without guessing which cycle they belonged to.
-- New messages are tied to the exact match cycle and cross-match references are rejected.
ALTER TABLE "chat_messages" ADD COLUMN "cycle_id" uuid;
ALTER TABLE "chat_messages" ADD CONSTRAINT "fk_chat_cycle_match" FOREIGN KEY ("cycle_id", "match_id") REFERENCES "match_cycles"("id", "match_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_chat_cycle_created" ON "chat_messages" ("cycle_id", "created_at" DESC, "id" DESC);
