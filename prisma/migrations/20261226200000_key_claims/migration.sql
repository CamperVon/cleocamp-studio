-- Cleo's own Muse (Brandon, 26 Dec 2026): a client that belongs to one
-- person, and keys handed over by a one-time link. Additive only.
ALTER TABLE "ApiClient" ADD COLUMN "personId" TEXT;
ALTER TABLE "ApiKey" ADD COLUMN "claimHash" TEXT,
  ADD COLUMN "claimSealed" TEXT,
  ADD COLUMN "claimExpiresAt" TIMESTAMP(3),
  ADD COLUMN "claimedAt" TIMESTAMP(3),
  ADD COLUMN "claimedById" TEXT;
CREATE UNIQUE INDEX "ApiKey_claimHash_key" ON "ApiKey"("claimHash");

INSERT INTO "ApiClient" ("id", "name", "scopes", "personId", "notes") VALUES
  ('cleo-muse', 'Cleo''s Muse', ARRAY['read','contacts','pii','correspondence','chats','system','write','apply','send'], 'per_cleo', 'Cleo''s personal agent (Brandon, 26 Dec 2026: full read and write, separate from Poke).')
ON CONFLICT ("id") DO NOTHING;
