-- Chat history for outside agents (14 Dec 2026). Additive only.

-- Who typed each message, from now on. Older rows stay null: sender unknown.
ALTER TABLE "ChatMessage" ADD COLUMN "personId" TEXT;
CREATE INDEX "ChatMessage_createdAt_idx" ON "ChatMessage"("createdAt");
CREATE INDEX "ChatMessage_personId_createdAt_idx" ON "ChatMessage"("personId", "createdAt");

-- What a chat-history read asked for and how many rows came back (never the rows).
ALTER TABLE "McpCall" ADD COLUMN "detail" JSONB;
