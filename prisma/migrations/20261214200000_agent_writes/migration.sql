-- Agent access, Phase 2 (Brandon, 13 Dec 2026): outside clients write
-- through lib/core/write.ts. One table is both the audit log and the
-- approval queue (WriteRequest); OrderRecord holds purchases a client
-- completes for the business. Adds only: no data changes except giving the
-- two seeded clients the write scope, as decided.

-- AlterEnum
ALTER TYPE "ActionItemSource" ADD VALUE 'API';

-- AlterEnum
ALTER TYPE "NoteSource" ADD VALUE 'API';

-- CreateTable
CREATE TABLE "WriteRequest" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "sourceRef" TEXT,
    "gate" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "recordEntity" TEXT,
    "recordId" TEXT,
    "recordVersion" INTEGER,
    "result" JSONB,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "undoneById" TEXT,
    "undoneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "WriteRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderRecord" (
    "id" TEXT NOT NULL,
    "merchant" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "orderedAt" TIMESTAMP(3) NOT NULL,
    "items" JSONB NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "subtotalCents" INTEGER,
    "shippingCents" INTEGER,
    "taxCents" INTEGER,
    "totalCents" INTEGER NOT NULL,
    "shipTo" TEXT,
    "carrier" TEXT,
    "trackingNumber" TEXT,
    "estimatedDelivery" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ORDERED',
    "notes" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "OrderRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WriteRequest_status_createdAt_idx" ON "WriteRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "WriteRequest_recordEntity_recordId_idx" ON "WriteRequest"("recordEntity", "recordId");

-- CreateIndex
CREATE UNIQUE INDEX "WriteRequest_clientId_idempotencyKey_key" ON "WriteRequest"("clientId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "OrderRecord_orderedAt_idx" ON "OrderRecord"("orderedAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrderRecord_merchant_orderNumber_key" ON "OrderRecord"("merchant", "orderNumber");


-- Change tracking, as for every other business table (20261213200000_agent_access).
CREATE TRIGGER "WriteRequest_bump" BEFORE UPDATE ON "WriteRequest" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "WriteRequest_track" AFTER INSERT OR UPDATE OR DELETE ON "WriteRequest" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "OrderRecord_bump" BEFORE UPDATE ON "OrderRecord" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "OrderRecord_track" AFTER INSERT OR UPDATE OR DELETE ON "OrderRecord" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');

-- Poke and Claude Code may write (Brandon, 13 Dec 2026), through the gates.
UPDATE "ApiClient" SET "scopes" = array_append("scopes", 'write')
WHERE "id" IN ('poke', 'claude-code') AND NOT ('write' = ANY("scopes"));

-- Research tasks are no longer named for one agent (Brandon, 13 Dec 2026:
-- "no agent-specific side doors"). A rename only: every row, id and number is kept.
ALTER TABLE "MuseTask" RENAME TO "ResearchTask";
ALTER TABLE "MuseQuestion" RENAME TO "ResearchQuestion";
ALTER TABLE "ResearchTask" RENAME CONSTRAINT "MuseTask_pkey" TO "ResearchTask_pkey";
ALTER TABLE "ResearchQuestion" RENAME CONSTRAINT "MuseQuestion_pkey" TO "ResearchQuestion_pkey";
ALTER TABLE "ResearchQuestion" RENAME CONSTRAINT "MuseQuestion_taskId_fkey" TO "ResearchQuestion_taskId_fkey";
ALTER INDEX "MuseTask_number_key" RENAME TO "ResearchTask_number_key";
ALTER INDEX "MuseTask_status_createdAt_idx" RENAME TO "ResearchTask_status_createdAt_idx";
ALTER INDEX "MuseQuestion_taskId_createdAt_idx" RENAME TO "ResearchQuestion_taskId_createdAt_idx";
ALTER SEQUENCE "MuseTask_number_seq" RENAME TO "ResearchTask_number_seq";
ALTER TRIGGER "MuseTask_bump" ON "ResearchTask" RENAME TO "ResearchTask_bump";
ALTER TRIGGER "MuseTask_track" ON "ResearchTask" RENAME TO "ResearchTask_track";
ALTER TRIGGER "MuseQuestion_bump" ON "ResearchQuestion" RENAME TO "ResearchQuestion_bump";
ALTER TRIGGER "MuseQuestion_track" ON "ResearchQuestion" RENAME TO "ResearchQuestion_track";
-- The change feed names tables as they are now.
UPDATE "ChangeLog" SET "entity" = 'ResearchTask' WHERE "entity" = 'MuseTask';
UPDATE "ChangeLog" SET "entity" = 'ResearchQuestion' WHERE "entity" = 'MuseQuestion';
