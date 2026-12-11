-- Seguimiento automático: retomar interesados, recordar pagos y horas.
ALTER TABLE "businesses" ADD COLUMN "followUpsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "businesses" ADD COLUMN "followUpDelayMinutes" INTEGER NOT NULL DEFAULT 180;
ALTER TABLE "businesses" ADD COLUMN "followUpOffer" TEXT NOT NULL DEFAULT '';
ALTER TABLE "businesses" ADD COLUMN "appointmentRemindersEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "conversations" ADD COLUMN "lastFollowUpAt" TIMESTAMP(3);
ALTER TABLE "orders" ADD COLUMN "paymentReminderAt" TIMESTAMP(3);
ALTER TABLE "appointments" ADD COLUMN "reminderSentAt" TIMESTAMP(3);
