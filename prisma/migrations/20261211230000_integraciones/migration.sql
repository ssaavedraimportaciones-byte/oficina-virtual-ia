-- Tiendas y sistemas de stock conectados, y enlaces privados de agenda/pedidos.
ALTER TABLE "businesses" ADD COLUMN "feedToken" TEXT;
CREATE UNIQUE INDEX "businesses_feedToken_key" ON "businesses"("feedToken");

CREATE TABLE "catalog_connections" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "credentials" TEXT NOT NULL,
    "autoSync" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastSummary" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "catalog_connections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "catalog_connections_businessId_source_key" ON "catalog_connections"("businessId", "source");
ALTER TABLE "catalog_connections" ADD CONSTRAINT "catalog_connections_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
