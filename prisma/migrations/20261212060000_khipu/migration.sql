-- Khipu: cobro por transferencia que se confirma solo.
ALTER TABLE "sales_settings" ADD COLUMN "khipuApiKey" TEXT;
ALTER TABLE "sales_settings" ADD COLUMN "khipuSecret" TEXT;
