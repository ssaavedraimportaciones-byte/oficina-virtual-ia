# Pendientes que necesitan migración o decisión (frente pipeline del agente)

Nada de esto se aplicó a ninguna base. El código actual funciona **sin** estos cambios; son mejoras para cuando se quiera.

## 1. Cola de pendientes como tabla (hoy: filas en `platform_settings`)

`lib/pendingReplies.ts` guarda las respuestas que no salieron (`pending_reply:<conversationId>`) y los
mensajes que esperan que la IA vuelva (`pending_ai:<conversationId>`) en `platform_settings`, sin
migración. Funciona, pero no se puede consultar ni medir bien. Tabla propuesta:

```prisma
model PendingReply {
  id             String   @id @default(uuid())
  businessId     String
  conversationId String
  kind           String   // "reply" (reenviar texto ya generado) | "ai" (volver a generar)
  text           String   @default("")
  messageId      String?  // mensaje del cliente que quedó sin contestar (kind = "ai")
  attempts       Int      @default(0)
  queuedAt       DateTime @default(now())

  @@unique([conversationId, kind])
  @@index([kind, queuedAt])
  @@map("pending_replies")
}
```

## Ya implementado (migración `20261222180000_aprendizaje_y_entrega`)

Aplicar la migración **antes** de desplegar el código. Solo agrega: `messages.deliveryStatus`,
`businesses.alertPhone`, `conversations.agentPausedAt` y la tabla `unanswered_questions` («Lo que no
supe responder»). El contador de derivadas sin atender ya se ve en el menú y en Conversaciones.

## Variables de entorno nuevas (todas opcionales)

| Variable | Por defecto | Qué hace |
| --- | --- | --- |
| `AGENT_CONTACT_LIMIT` | 20 | Mensajes por contacto cada 10 min antes de frenar (triple por hora). |
| `HANDOFF_SLA_MINUTES` | 15 | Minutos sin respuesta humana antes de avisarle al cliente y recordar al dueño. 0 lo desactiva. |
| `AGENT_AUTO_RESUME_HOURS` | 12 | Horas sin actividad para reanudar una conversación pausada. 0 lo desactiva. |
| `ANTHROPIC_SMALL_MODEL` | `claude-haiku-5-5` | Modelo chico para la ficha del contacto. |
