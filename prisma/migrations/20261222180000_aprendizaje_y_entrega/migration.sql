-- Solo aditiva: el código anterior sigue funcionando con estos cambios ya aplicados.

-- Teléfono del dueño para avisarle por WhatsApp cuando el agente deriva (solo dígitos, con país)
ALTER TABLE "businesses" ADD COLUMN IF NOT EXISTS "alertPhone" TEXT NOT NULL DEFAULT '';

-- Estado de entrega que informa Meta: sent | delivered | read | failed
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "deliveryStatus" TEXT;

-- Desde cuándo está pausado el agente en la conversación
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "agentPausedAt" TIMESTAMP(3);

-- «Lo que no supe responder»: preguntas que el dueño contesta una vez y pasan al conocimiento
CREATE TABLE IF NOT EXISTS "unanswered_questions" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "conversationId" TEXT,
    "question" TEXT NOT NULL,
    "context" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pendiente',
    "answer" TEXT NOT NULL DEFAULT '',
    "timesAsked" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "unanswered_questions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "unanswered_questions_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "unanswered_questions_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "unanswered_questions_businessId_status_createdAt_idx" ON "unanswered_questions"("businessId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "unanswered_questions_conversationId_idx" ON "unanswered_questions"("conversationId");
