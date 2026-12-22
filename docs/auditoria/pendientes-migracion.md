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

## 2. Estado de entrega por mensaje

Hoy el `wamid` del mensaje saliente se guarda en `Message.externalId` y los `statuses: failed` de Meta
quedan como incidente (sin datos del cliente). Para marcar en el panel «no entregado» en el mensaje
concreto haría falta una columna:

```sql
ALTER TABLE messages ADD COLUMN "deliveryStatus" text;  -- sent | delivered | read | failed
```

## 3. Teléfono de aviso del dueño

Las derivaciones a humano avisan por correo a los dueños y por WhatsApp a los **vendedores activos con
número** (si no hay vendedor asignado). No existe un teléfono del dueño, así que un negocio sin
vendedores solo recibe correo. Propuesta:

```sql
ALTER TABLE businesses ADD COLUMN "alertPhone" text NOT NULL DEFAULT '';
```

más un campo en «Configurar» del panel y usarlo en `alertSellersByWhatsApp` (lib/notifications.ts).

## 4. Momento exacto de la derivación

El plazo de atención (`HANDOFF_SLA_MINUTES`, 15 por defecto) y la reanudación automática
(`AGENT_AUTO_RESUME_HOURS`, 12 por defecto; 0 la desactiva) se calculan con el último mensaje de la
conversación porque no hay `agentPausedAt`. Con la columna sería exacto:

```sql
ALTER TABLE conversations ADD COLUMN "agentPausedAt" timestamptz;
```

## 5. Contador «derivadas sin atender» en el panel

`countUnattendedHandoffs(businessId)` (lib/pipelineRecovery.ts) ya existe y está probado; falta mostrarlo
en el panel (página de conversaciones / resumen). No se tocó la interfaz del panel en este frente.

## Variables de entorno nuevas (todas opcionales)

| Variable | Por defecto | Qué hace |
| --- | --- | --- |
| `AGENT_CONTACT_LIMIT` | 20 | Mensajes por contacto cada 10 min antes de frenar (triple por hora). |
| `HANDOFF_SLA_MINUTES` | 15 | Minutos sin respuesta humana antes de avisarle al cliente y recordar al dueño. 0 lo desactiva. |
| `AGENT_AUTO_RESUME_HOURS` | 12 | Horas sin actividad para reanudar una conversación pausada. 0 lo desactiva. |
| `ANTHROPIC_SMALL_MODEL` | `claude-haiku-5-5` | Modelo chico para la ficha del contacto. |
