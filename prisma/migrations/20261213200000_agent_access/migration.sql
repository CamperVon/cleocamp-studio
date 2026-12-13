-- Agent access, part 1 (13 Dec 2026): every business table gets an
-- updated-at time and a version kept current by the database itself, and a
-- ChangeLog row on every insert, update and delete, whatever code made the
-- change. Additive only: no column is dropped or retyped, no row is removed.
-- Nothing in the app reads these yet except /api/v1 and /api/mcp.

-- AlterTable
ALTER TABLE "Person" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Location" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Colorway" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ProductVariant" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Component" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ComponentLocationStock" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "BomLine" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "PendingReceipt" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "InventoryEvent" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ProductionRun" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ProductionRunLine" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ProductionRunCost" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "PurchaseOrderLine" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ActionItem" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Alert" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ChatThread" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ChatAttachment" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "NotificationSettings" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "DocumentDefaults" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "SalesSnapshot" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ForecastResult" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "CalendarEvent" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "FileLink" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "InboundEmail" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "DailyBrief" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "FinancialSnapshot" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "SentEmail" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "DigestSend" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "WholesaleAccount" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "WholesaleShipment" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "WholesaleShipmentLine" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "SupportCase" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "SupportMessage" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Stylist" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StylistPull" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StylistPullLine" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StylistRequest" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StylistStockEvent" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "LineSheetRow" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "LineSheetMeta" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "CustomerNotice" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "MouseIssue" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StoredFile" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StoredFileLink" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "MuseTask" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "MuseQuestion" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Style" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Pattern" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StyleCode" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "KitPart" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "TelnyxMessage" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "McpClient" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "McpCall" ADD COLUMN     "surface" TEXT NOT NULL DEFAULT 'mcp';

-- AlterTable
ALTER TABLE "RetiredStyleNumber" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "DriveRecent" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "ApiClient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scopes" TEXT[],
    "rateLimitPerMinute" INTEGER NOT NULL DEFAULT 120,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ApiClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChangeLog" (
    "seq" BIGSERIAL NOT NULL,
    "entity" TEXT NOT NULL,
    "rowId" TEXT NOT NULL,
    "op" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT,
    "version" INTEGER,

    CONSTRAINT "ChangeLog_pkey" PRIMARY KEY ("seq")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "ApiKey_clientId_idx" ON "ApiKey"("clientId");

-- CreateIndex
CREATE INDEX "ChangeLog_entity_rowId_seq_idx" ON "ChangeLog"("entity", "rowId", "seq");

-- CreateIndex
CREATE INDEX "ChangeLog_at_idx" ON "ChangeLog"("at");

-- CreateIndex
CREATE INDEX "McpCall_clientId_createdAt_idx" ON "McpCall"("clientId", "createdAt");

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ApiClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing rows: their last change is not known, so start from when they were made.
UPDATE "Person" SET "updatedAt" = "createdAt";
UPDATE "Location" SET "updatedAt" = "createdAt";
UPDATE "Vendor" SET "updatedAt" = "createdAt";
UPDATE "Product" SET "updatedAt" = "createdAt";
UPDATE "ProductVariant" SET "updatedAt" = "createdAt";
UPDATE "Component" SET "updatedAt" = "createdAt";
UPDATE "PendingReceipt" SET "updatedAt" = "createdAt";
UPDATE "InventoryEvent" SET "updatedAt" = "createdAt";
UPDATE "ProductionRun" SET "updatedAt" = "createdAt";
UPDATE "PurchaseOrder" SET "updatedAt" = "createdAt";
UPDATE "ActionItem" SET "updatedAt" = "createdAt";
UPDATE "Alert" SET "updatedAt" = "createdAt";
UPDATE "Note" SET "updatedAt" = "createdAt";
UPDATE "ChatThread" SET "updatedAt" = "createdAt";
UPDATE "ChatMessage" SET "updatedAt" = "createdAt";
UPDATE "ChatAttachment" SET "updatedAt" = "createdAt";
UPDATE "CalendarEvent" SET "updatedAt" = "createdAt";
UPDATE "FileLink" SET "updatedAt" = "createdAt";
UPDATE "InboundEmail" SET "updatedAt" = "createdAt";
UPDATE "DailyBrief" SET "updatedAt" = "createdAt";
UPDATE "FinancialSnapshot" SET "updatedAt" = "createdAt";
UPDATE "SentEmail" SET "updatedAt" = "createdAt";
UPDATE "WholesaleAccount" SET "updatedAt" = "createdAt";
UPDATE "WholesaleShipment" SET "updatedAt" = "createdAt";
UPDATE "SupportMessage" SET "updatedAt" = "createdAt";
UPDATE "Stylist" SET "updatedAt" = "createdAt";
UPDATE "StylistPull" SET "updatedAt" = "createdAt";
UPDATE "StylistRequest" SET "updatedAt" = "createdAt";
UPDATE "StylistStockEvent" SET "updatedAt" = "createdAt";
UPDATE "CustomerNotice" SET "updatedAt" = "createdAt";
UPDATE "MouseIssue" SET "updatedAt" = "createdAt";
UPDATE "StoredFile" SET "updatedAt" = "createdAt";
UPDATE "StoredFileLink" SET "updatedAt" = "createdAt";
UPDATE "MuseTask" SET "updatedAt" = "createdAt";
UPDATE "MuseQuestion" SET "updatedAt" = "createdAt";
UPDATE "StyleCode" SET "updatedAt" = "createdAt";
UPDATE "KitPart" SET "updatedAt" = "createdAt";
UPDATE "McpClient" SET "updatedAt" = "createdAt";
UPDATE "ApiClient" SET "updatedAt" = "createdAt";

-- Keeps updatedAt and version current on every real change, from any writer.
-- A write that changes no value keeps the version (and logs nothing); its
-- updatedAt is whatever the writer set, as before this migration, because a
-- few places read a same-value re-save as "checked just now".
CREATE OR REPLACE FUNCTION change_log_bump() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'updatedAt' - 'version') = (to_jsonb(OLD) - 'updatedAt' - 'version') THEN
    NEW."version" := OLD."version";
  ELSE
    NEW."updatedAt" := (now() AT TIME ZONE 'UTC');
    NEW."version" := OLD."version" + 1;
  END IF;
  RETURN NEW;
END $$;

-- One ChangeLog row per change. TG_ARGV[0] is the table's id column. The
-- writer may name itself with SET LOCAL app.actor; most do not yet.
CREATE OR REPLACE FUNCTION change_log_track() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  who text := nullif(current_setting('app.actor', true), '');
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "ChangeLog" ("entity", "rowId", "op", "at", "actor", "version")
      VALUES (TG_TABLE_NAME, to_jsonb(OLD) ->> TG_ARGV[0], 'DELETE', (now() AT TIME ZONE 'UTC'), who, NULL);
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW."version" = OLD."version" THEN
    RETURN NEW;
  END IF;
  INSERT INTO "ChangeLog" ("entity", "rowId", "op", "at", "actor", "version")
    VALUES (TG_TABLE_NAME, to_jsonb(NEW) ->> TG_ARGV[0], TG_OP, (now() AT TIME ZONE 'UTC'), who, NEW."version");
  RETURN NEW;
END $$;

CREATE TRIGGER "Person_bump" BEFORE UPDATE ON "Person" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Person_track" AFTER INSERT OR UPDATE OR DELETE ON "Person" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Location_bump" BEFORE UPDATE ON "Location" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Location_track" AFTER INSERT OR UPDATE OR DELETE ON "Location" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Vendor_bump" BEFORE UPDATE ON "Vendor" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Vendor_track" AFTER INSERT OR UPDATE OR DELETE ON "Vendor" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Product_bump" BEFORE UPDATE ON "Product" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Product_track" AFTER INSERT OR UPDATE OR DELETE ON "Product" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Colorway_bump" BEFORE UPDATE ON "Colorway" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Colorway_track" AFTER INSERT OR UPDATE OR DELETE ON "Colorway" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ProductVariant_bump" BEFORE UPDATE ON "ProductVariant" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ProductVariant_track" AFTER INSERT OR UPDATE OR DELETE ON "ProductVariant" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Component_bump" BEFORE UPDATE ON "Component" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Component_track" AFTER INSERT OR UPDATE OR DELETE ON "Component" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ComponentLocationStock_bump" BEFORE UPDATE ON "ComponentLocationStock" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ComponentLocationStock_track" AFTER INSERT OR UPDATE OR DELETE ON "ComponentLocationStock" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "BomLine_bump" BEFORE UPDATE ON "BomLine" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "BomLine_track" AFTER INSERT OR UPDATE OR DELETE ON "BomLine" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "PendingReceipt_bump" BEFORE UPDATE ON "PendingReceipt" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "PendingReceipt_track" AFTER INSERT OR UPDATE OR DELETE ON "PendingReceipt" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "InventoryEvent_bump" BEFORE UPDATE ON "InventoryEvent" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "InventoryEvent_track" AFTER INSERT OR UPDATE OR DELETE ON "InventoryEvent" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ProductionRun_bump" BEFORE UPDATE ON "ProductionRun" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ProductionRun_track" AFTER INSERT OR UPDATE OR DELETE ON "ProductionRun" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ProductionRunLine_bump" BEFORE UPDATE ON "ProductionRunLine" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ProductionRunLine_track" AFTER INSERT OR UPDATE OR DELETE ON "ProductionRunLine" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ProductionRunCost_bump" BEFORE UPDATE ON "ProductionRunCost" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ProductionRunCost_track" AFTER INSERT OR UPDATE OR DELETE ON "ProductionRunCost" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "PurchaseOrder_bump" BEFORE UPDATE ON "PurchaseOrder" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "PurchaseOrder_track" AFTER INSERT OR UPDATE OR DELETE ON "PurchaseOrder" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "PurchaseOrderLine_bump" BEFORE UPDATE ON "PurchaseOrderLine" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "PurchaseOrderLine_track" AFTER INSERT OR UPDATE OR DELETE ON "PurchaseOrderLine" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ActionItem_bump" BEFORE UPDATE ON "ActionItem" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ActionItem_track" AFTER INSERT OR UPDATE OR DELETE ON "ActionItem" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Alert_bump" BEFORE UPDATE ON "Alert" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Alert_track" AFTER INSERT OR UPDATE OR DELETE ON "Alert" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Note_bump" BEFORE UPDATE ON "Note" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Note_track" AFTER INSERT OR UPDATE OR DELETE ON "Note" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ChatThread_bump" BEFORE UPDATE ON "ChatThread" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ChatThread_track" AFTER INSERT OR UPDATE OR DELETE ON "ChatThread" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ChatMessage_bump" BEFORE UPDATE ON "ChatMessage" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ChatMessage_track" AFTER INSERT OR UPDATE OR DELETE ON "ChatMessage" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ChatAttachment_bump" BEFORE UPDATE ON "ChatAttachment" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ChatAttachment_track" AFTER INSERT OR UPDATE OR DELETE ON "ChatAttachment" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "NotificationSettings_bump" BEFORE UPDATE ON "NotificationSettings" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "NotificationSettings_track" AFTER INSERT OR UPDATE OR DELETE ON "NotificationSettings" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "DocumentDefaults_bump" BEFORE UPDATE ON "DocumentDefaults" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "DocumentDefaults_track" AFTER INSERT OR UPDATE OR DELETE ON "DocumentDefaults" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "SalesSnapshot_bump" BEFORE UPDATE ON "SalesSnapshot" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "SalesSnapshot_track" AFTER INSERT OR UPDATE OR DELETE ON "SalesSnapshot" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ForecastResult_bump" BEFORE UPDATE ON "ForecastResult" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ForecastResult_track" AFTER INSERT OR UPDATE OR DELETE ON "ForecastResult" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "CalendarEvent_bump" BEFORE UPDATE ON "CalendarEvent" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "CalendarEvent_track" AFTER INSERT OR UPDATE OR DELETE ON "CalendarEvent" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "FileLink_bump" BEFORE UPDATE ON "FileLink" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "FileLink_track" AFTER INSERT OR UPDATE OR DELETE ON "FileLink" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "InboundEmail_bump" BEFORE UPDATE ON "InboundEmail" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "InboundEmail_track" AFTER INSERT OR UPDATE OR DELETE ON "InboundEmail" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "DailyBrief_bump" BEFORE UPDATE ON "DailyBrief" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "DailyBrief_track" AFTER INSERT OR UPDATE OR DELETE ON "DailyBrief" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "FinancialSnapshot_bump" BEFORE UPDATE ON "FinancialSnapshot" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "FinancialSnapshot_track" AFTER INSERT OR UPDATE OR DELETE ON "FinancialSnapshot" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "SentEmail_bump" BEFORE UPDATE ON "SentEmail" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "SentEmail_track" AFTER INSERT OR UPDATE OR DELETE ON "SentEmail" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "DigestSend_bump" BEFORE UPDATE ON "DigestSend" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "DigestSend_track" AFTER INSERT OR UPDATE OR DELETE ON "DigestSend" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "WholesaleAccount_bump" BEFORE UPDATE ON "WholesaleAccount" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "WholesaleAccount_track" AFTER INSERT OR UPDATE OR DELETE ON "WholesaleAccount" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "WholesaleShipment_bump" BEFORE UPDATE ON "WholesaleShipment" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "WholesaleShipment_track" AFTER INSERT OR UPDATE OR DELETE ON "WholesaleShipment" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "WholesaleShipmentLine_bump" BEFORE UPDATE ON "WholesaleShipmentLine" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "WholesaleShipmentLine_track" AFTER INSERT OR UPDATE OR DELETE ON "WholesaleShipmentLine" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "SupportCase_bump" BEFORE UPDATE ON "SupportCase" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "SupportCase_track" AFTER INSERT OR UPDATE OR DELETE ON "SupportCase" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "SupportMessage_bump" BEFORE UPDATE ON "SupportMessage" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "SupportMessage_track" AFTER INSERT OR UPDATE OR DELETE ON "SupportMessage" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Stylist_bump" BEFORE UPDATE ON "Stylist" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Stylist_track" AFTER INSERT OR UPDATE OR DELETE ON "Stylist" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "StylistPull_bump" BEFORE UPDATE ON "StylistPull" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "StylistPull_track" AFTER INSERT OR UPDATE OR DELETE ON "StylistPull" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "StylistPullLine_bump" BEFORE UPDATE ON "StylistPullLine" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "StylistPullLine_track" AFTER INSERT OR UPDATE OR DELETE ON "StylistPullLine" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "StylistRequest_bump" BEFORE UPDATE ON "StylistRequest" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "StylistRequest_track" AFTER INSERT OR UPDATE OR DELETE ON "StylistRequest" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "StylistStockEvent_bump" BEFORE UPDATE ON "StylistStockEvent" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "StylistStockEvent_track" AFTER INSERT OR UPDATE OR DELETE ON "StylistStockEvent" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "LineSheetRow_bump" BEFORE UPDATE ON "LineSheetRow" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "LineSheetRow_track" AFTER INSERT OR UPDATE OR DELETE ON "LineSheetRow" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "LineSheetMeta_bump" BEFORE UPDATE ON "LineSheetMeta" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "LineSheetMeta_track" AFTER INSERT OR UPDATE OR DELETE ON "LineSheetMeta" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Customer_bump" BEFORE UPDATE ON "Customer" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Customer_track" AFTER INSERT OR UPDATE OR DELETE ON "Customer" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Contact_bump" BEFORE UPDATE ON "Contact" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Contact_track" AFTER INSERT OR UPDATE OR DELETE ON "Contact" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "CustomerNotice_bump" BEFORE UPDATE ON "CustomerNotice" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "CustomerNotice_track" AFTER INSERT OR UPDATE OR DELETE ON "CustomerNotice" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "MouseIssue_bump" BEFORE UPDATE ON "MouseIssue" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "MouseIssue_track" AFTER INSERT OR UPDATE OR DELETE ON "MouseIssue" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "StoredFile_bump" BEFORE UPDATE ON "StoredFile" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "StoredFile_track" AFTER INSERT OR UPDATE OR DELETE ON "StoredFile" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "StoredFileLink_bump" BEFORE UPDATE ON "StoredFileLink" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "StoredFileLink_track" AFTER INSERT OR UPDATE OR DELETE ON "StoredFileLink" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "MuseTask_bump" BEFORE UPDATE ON "MuseTask" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "MuseTask_track" AFTER INSERT OR UPDATE OR DELETE ON "MuseTask" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "MuseQuestion_bump" BEFORE UPDATE ON "MuseQuestion" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "MuseQuestion_track" AFTER INSERT OR UPDATE OR DELETE ON "MuseQuestion" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Style_bump" BEFORE UPDATE ON "Style" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Style_track" AFTER INSERT OR UPDATE OR DELETE ON "Style" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "Pattern_bump" BEFORE UPDATE ON "Pattern" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "Pattern_track" AFTER INSERT OR UPDATE OR DELETE ON "Pattern" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "StyleCode_bump" BEFORE UPDATE ON "StyleCode" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "StyleCode_track" AFTER INSERT OR UPDATE OR DELETE ON "StyleCode" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "KitPart_bump" BEFORE UPDATE ON "KitPart" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "KitPart_track" AFTER INSERT OR UPDATE OR DELETE ON "KitPart" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "TelnyxMessage_bump" BEFORE UPDATE ON "TelnyxMessage" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "TelnyxMessage_track" AFTER INSERT OR UPDATE OR DELETE ON "TelnyxMessage" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "McpClient_bump" BEFORE UPDATE ON "McpClient" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "McpClient_track" AFTER INSERT OR UPDATE OR DELETE ON "McpClient" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "RetiredStyleNumber_bump" BEFORE UPDATE ON "RetiredStyleNumber" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "RetiredStyleNumber_track" AFTER INSERT OR UPDATE OR DELETE ON "RetiredStyleNumber" FOR EACH ROW EXECUTE FUNCTION change_log_track('number');
CREATE TRIGGER "DriveRecent_bump" BEFORE UPDATE ON "DriveRecent" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "DriveRecent_track" AFTER INSERT OR UPDATE OR DELETE ON "DriveRecent" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
CREATE TRIGGER "ApiClient_bump" BEFORE UPDATE ON "ApiClient" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "ApiClient_track" AFTER INSERT OR UPDATE OR DELETE ON "ApiClient" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');

-- The two clients known today. Neither has a key until one is issued on the
-- Connector page. "read" is the business records; the rest are kept apart.
INSERT INTO "ApiClient" ("id", "name", "scopes", "notes") VALUES
  ('poke', 'Poke', ARRAY['read','contacts','pii','correspondence','chats','system'], 'Brandon''s personal agent (13 Dec 2026: reads what Claude Code can).'),
  ('claude-code', 'Claude Code', ARRAY['read','contacts','pii','correspondence','chats','system'], 'The app''s builder.')
ON CONFLICT ("id") DO NOTHING;
