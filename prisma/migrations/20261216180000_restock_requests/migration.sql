-- "Notify me when it's back" signups (16 Dec 2026). Additive only.
CREATE TABLE "RestockRequest" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "shopifyVariantId" TEXT NOT NULL,
    "shopifyProductId" TEXT NOT NULL,
    "productTitle" TEXT NOT NULL,
    "variantTitle" TEXT NOT NULL,
    "productUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifiedAt" TIMESTAMP(3),
    "notifiedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "RestockRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RestockRequest_email_shopifyVariantId_key" ON "RestockRequest"("email", "shopifyVariantId");
CREATE INDEX "RestockRequest_shopifyVariantId_notifiedAt_idx" ON "RestockRequest"("shopifyVariantId", "notifiedAt");

CREATE TRIGGER "RestockRequest_bump" BEFORE UPDATE ON "RestockRequest" FOR EACH ROW EXECUTE FUNCTION change_log_bump();
CREATE TRIGGER "RestockRequest_track" AFTER INSERT OR UPDATE OR DELETE ON "RestockRequest" FOR EACH ROW EXECUTE FUNCTION change_log_track('id');
