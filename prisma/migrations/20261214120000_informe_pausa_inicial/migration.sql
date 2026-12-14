-- Plan Inicial (negocios de una persona)
ALTER TYPE "Plan" ADD VALUE IF NOT EXISTS 'INICIAL' BEFORE 'BASICO';

-- Pausa del plan en temporada baja
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "planPausedAt" TIMESTAMP(3);

-- Informe mensual: último mes enviado
ALTER TABLE "businesses" ADD COLUMN IF NOT EXISTS "monthlyReportSentFor" TEXT;
