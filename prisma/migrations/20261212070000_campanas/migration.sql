-- Campañas: envíos masivos con plantilla de WhatsApp.
CREATE TABLE "campaigns" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "templateLang" TEXT NOT NULL DEFAULT 'es',
    "templateVars" INTEGER NOT NULL DEFAULT 0,
    "filterStage" TEXT NOT NULL DEFAULT '',
    "filterSource" TEXT NOT NULL DEFAULT '',
    "filterIdleDays" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'borrador',
    "total" INTEGER NOT NULL DEFAULT 0,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "campaigns_businessId_createdAt_idx" ON "campaigns"("businessId", "createdAt");
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "campaign_targets" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactHandle" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pendiente',
    "error" TEXT,
    "sentAt" TIMESTAMP(3),
    CONSTRAINT "campaign_targets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "campaign_targets_campaignId_conversationId_key" ON "campaign_targets"("campaignId", "conversationId");
CREATE INDEX "campaign_targets_campaignId_status_idx" ON "campaign_targets"("campaignId", "status");
ALTER TABLE "campaign_targets" ADD CONSTRAINT "campaign_targets_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
