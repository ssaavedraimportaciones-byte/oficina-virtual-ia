-- Tablero de ventas: etapa, canal de adquisición y vendedor a cargo.
CREATE TABLE "sellers" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sellers_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sellers_businessId_idx" ON "sellers"("businessId");
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "conversations" ADD COLUMN "stage" TEXT NOT NULL DEFAULT 'nuevo';
ALTER TABLE "conversations" ADD COLUMN "stageChangedAt" TIMESTAMP(3);
ALTER TABLE "conversations" ADD COLUMN "source" TEXT NOT NULL DEFAULT '';
ALTER TABLE "conversations" ADD COLUMN "sellerId" TEXT;
CREATE INDEX "conversations_businessId_stage_idx" ON "conversations"("businessId", "stage");
CREATE INDEX "conversations_sellerId_idx" ON "conversations"("sellerId");
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "sellers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
