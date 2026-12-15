import { BRAND } from './brand'
import nodemailer, { type Transporter } from 'nodemailer'
import type { PlanName } from './plans'

/**
 * Envío de mail vía SMTP genérico: funciona con cualquier proveedor (Gmail,
 * SES, Resend, Postmark, Mailgun, tu propio servidor) sin atarse a un SDK de
 * uno en particular. Si no está configurado, sendEmail no explota — devuelve
 * { sent: false } y quien llama decide qué hacer (ver lib/auth.ts: los flujos
 * de recuperación/verificación son best-effort a propósito).
 */

let transporter: Transporter | null | undefined

/** Con usuario pero sin contraseña el servidor rechaza cada envío (530): eso es "a medio configurar", no configurado. */
export function emailConfigured(): boolean {
  if (!process.env.SMTP_HOST) return false
  return !process.env.SMTP_USER || Boolean(process.env.SMTP_PASS)
}

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter
  if (!emailConfigured()) {
    if (process.env.SMTP_HOST) console.warn('[email] falta SMTP_PASS: los correos no se envían hasta cargarla.')
    transporter = null
    return transporter
  }

  const host = process.env.SMTP_HOST as string
  const port = Number(process.env.SMTP_PORT || 587)
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS

  transporter = nodemailer.createTransport({
    host,
    port,
    // 465 es el puerto estándar de SMTPS (TLS implícito); el resto asume STARTTLS.
    secure: port === 465,
    auth: user && pass ? { user, pass } : undefined,
  })
  return transporter
}

export interface SendEmailInput {
  to: string
  subject: string
  html: string
  text: string
}

export async function sendEmail(input: SendEmailInput): Promise<{ sent: boolean }> {
  const transport = getTransporter()
  if (!transport) return { sent: false }

  const from = process.env.EMAIL_FROM || `${BRAND.name} <no-responder@zerovisto.local>`

  try {
    await transport.sendMail({ from, ...input })
    return { sent: true }
  } catch (error) {
    // Best-effort: quien llama no debe romperse porque el SMTP falló, pero
    // conviene que quede en los logs del servidor para poder diagnosticarlo.
    console.error('[email] no se pudo enviar:', error)
    return { sent: false }
  }
}

/**
 * El nombre del contacto lo elige quien escribe por WhatsApp/Instagram: sin
 * escapar, alguien puede meter HTML (un link falso) en el mail que le llega
 * al dueño del negocio.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function emailShell(title: string, bodyHtml: string, actionUrl: string, actionLabel: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:32px;background:#030712;font-family:ui-sans-serif,system-ui,sans-serif;color:#e5e7eb;">
    <div style="max-width:480px;margin:0 auto;">
      <p style="color:#f59e0b;font-weight:600;font-family:monospace;font-size:18px;margin:0 0 24px;">${BRAND.name}</p>
      <h1 style="font-size:20px;margin:0 0 16px;color:#fff;">${title}</h1>
      <div style="font-size:14px;line-height:1.6;color:#d1d5db;">${bodyHtml}</div>
      <a href="${actionUrl}" style="display:inline-block;margin-top:24px;background:#f59e0b;color:#030712;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:6px;font-size:14px;">${actionLabel}</a>
      <p style="margin-top:24px;font-size:12px;color:#6b7280;word-break:break-all;">Si el botón no funciona, copia este link:<br />${actionUrl}</p>
    </div>
  </body>
</html>`
}

export function passwordResetEmail(resetUrl: string) {
  return {
    subject: `Restablecer tu contraseña — ${BRAND.name}`,
    html: emailShell(
      'Restablecer tu contraseña',
      'Pediste restablecer tu contraseña. Este link vale por 1 hora y se puede usar una sola vez. Si no fuiste tú, ignora este mail: tu contraseña actual sigue funcionando.',
      resetUrl,
      'Elegir nueva contraseña',
    ),
    text: `Restablecer tu contraseña: ${resetUrl}\n\nEste link vale por 1 hora. Si no pediste esto, ignora el mail.`,
  }
}

export function verifyEmailMessage(verifyUrl: string) {
  return {
    subject: `Confirma tu email — ${BRAND.name}`,
    html: emailShell(
      'Confirma tu email',
      'Para terminar de activar tu cuenta, confirma que esta es tu casilla. El link vale por 24 horas.',
      verifyUrl,
      'Confirmar email',
    ),
    text: `Confirma tu email: ${verifyUrl}\n\nEste link vale por 24 horas.`,
  }
}

export function newConversationEmail(businessName: string, contactName: string, conversationUrl: string) {
  return {
    subject: `Nueva conversación en ${businessName} — ${BRAND.name}`,
    html: emailShell(
      'Tienes una conversación nueva',
      `<strong>${escapeHtml(contactName)}</strong> te escribió por primera vez en <strong>${escapeHtml(businessName)}</strong>. El agente ya respondió; revisa que haya quedado bien.`,
      conversationUrl,
      'Ver conversación',
    ),
    text: `${contactName} te escribió por primera vez en ${businessName}.\n\nVer conversación: ${conversationUrl}`,
  }
}

export function handoffEmail(
  businessName: string,
  contactName: string,
  reason: string,
  conversationUrl: string,
) {
  return {
    subject: `${contactName} necesita que le responda una persona — ${businessName}`,
    html: emailShell(
      'Una conversación necesita a alguien del equipo',
      `El agente de <strong>${escapeHtml(businessName)}</strong> le pasó la conversación con <strong>${escapeHtml(contactName)}</strong> al equipo y dejó de responder solo.<br /><br />Motivo: ${escapeHtml(reason)}<br /><br />Responde desde el panel; cuando termines puedes volver a activar al agente.`,
      conversationUrl,
      'Responder ahora',
    ),
    text: `El agente le pasó la conversación con ${contactName} (${businessName}) al equipo.\n\nMotivo: ${reason}\n\nResponder: ${conversationUrl}`,
  }
}

export function quotaReachedEmail(
  businessName: string,
  usage: { plan: PlanName; limit: number | null },
  accountUrl: string,
) {
  const upgrade =
    usage.plan === 'FREE'
      ? ' Pasándote a un plan pago el límite sube y el agente vuelve a responder solo.'
      : ' Escríbenos si necesitas aumentar el límite.'
  return {
    subject: `${businessName}: el agente llegó al límite de respuestas de este mes — ${BRAND.name}`,
    html: emailShell(
      'El agente dejó de responder solo',
      `<strong>${escapeHtml(businessName)}</strong> llegó al límite de <strong>${usage.limit}</strong> respuestas automáticas de este mes. Hasta el día 1 los mensajes nuevos se siguen guardando y los clientes reciben un aviso de que una persona los va a contestar, pero el agente no responde.${upgrade}`,
      accountUrl,
      'Ver mi plan',
    ),
    text: `${businessName} llegó al límite de ${usage.limit} respuestas automáticas de este mes. Los mensajes nuevos se guardan pero el agente no responde hasta el día 1.${upgrade}\n\nVer mi plan: ${accountUrl}`,
  }
}

/** El cliente dice que ya transfirió: alguien tiene que mirar la cuenta y confirmar. */
export function paymentToReviewEmail(businessName: string, contactName: string, total: string, ordersUrl: string) {
  return {
    subject: `Revisa la transferencia de ${contactName} (${total}) — ${businessName}`,
    html: emailShell(
      'Un cliente dice que ya pagó',
      `<strong>${escapeHtml(contactName)}</strong> avisó que transfirió <strong>${escapeHtml(total)}</strong> por su pedido en <strong>${escapeHtml(businessName)}</strong>.<br /><br />Revisa tu cuenta y, si llegó, aprieta «Pago recibido»: el pedido pasa a cocina y el agente le confirma al cliente. Si no llegó, déjalo como está o anúlalo.`,
      ordersUrl,
      'Revisar el pedido',
    ),
    text: `${contactName} avisó que transfirió ${total} por su pedido en ${businessName}. Revisa tu cuenta y confírmalo en el panel: ${ordersUrl}`,
  }
}

/** Un producto bajó del mínimo o se agotó. */
export function stockAlertEmail(businessName: string, lines: string[], catalogUrl: string) {
  return {
    subject: `Inventario: ${lines.length === 1 ? lines[0] : `${lines.length} productos por reponer`} — ${businessName}`,
    html: emailShell(
      'Quedan pocas unidades',
      `En <strong>${escapeHtml(businessName)}</strong>:<br /><br />${lines.map((l) => `• ${escapeHtml(l)}`).join('<br />')}<br /><br />El agente ya no ofrece lo agotado. Cuando repongas, actualiza el stock en tu catálogo.`,
      catalogUrl,
      'Ver mi catálogo',
    ),
    text: `En ${businessName}:\n${lines.map((l) => `- ${l}`).join('\n')}\n\nActualiza el stock: ${catalogUrl}`,
  }
}

export interface EmailCheck {
  ok: boolean
  /** Qué pasó, en palabras del dueño, sin datos secretos. */
  message: string
  /** Código o respuesta del servidor SMTP, para diagnosticar (nunca incluye la contraseña). */
  detail?: string
  host?: string
  port?: number
  user?: string
}

/**
 * Traduce el error del servidor SMTP a qué hay que arreglar. Pensado para Zoho
 * (los textos de sus respuestas), pero sirve para cualquier proveedor.
 */
export function explainSmtpError(error: unknown): { message: string; detail: string } {
  const e = (error ?? {}) as { code?: string; responseCode?: number; response?: string; message?: string }
  const detail = [e.code, e.responseCode, e.response ?? e.message].filter(Boolean).join(' · ').slice(0, 300)
  const text = `${e.response ?? ''} ${e.message ?? ''}`.toLowerCase()
  if (e.responseCode === 535 || e.code === 'EAUTH' || text.includes('authentication')) {
    return {
      detail,
      message:
        'Zoho rechazó el usuario o la contraseña. Si la cuenta tiene verificación en dos pasos, SMTP_PASS tiene que ser una «contraseña específica de aplicación» (Zoho Mail → Mi cuenta → Seguridad → Contraseñas de aplicación), no la contraseña normal. Revisa también que el acceso SMTP esté activado en Zoho Mail → Configuración → Correo → POP/IMAP/SMTP.',
    }
  }
  if (e.responseCode === 553 || e.responseCode === 550 || text.includes('relaying') || text.includes('sender')) {
    return {
      detail,
      message: 'Zoho no deja enviar con ese remitente: EMAIL_FROM tiene que ser la misma casilla que SMTP_USER (o un alias verificado de ella).',
    }
  }
  if (e.code === 'ETIMEDOUT' || e.code === 'ECONNECTION' || e.code === 'ESOCKET' || e.code === 'ECONNREFUSED' || e.code === 'EDNS') {
    return {
      detail,
      message: 'No se pudo conectar con el servidor de correo. Revisa SMTP_HOST (smtppro.zoho.com para correo con dominio propio) y SMTP_PORT (465).',
    }
  }
  return { detail, message: 'El servidor de correo devolvió un error. El detalle de abajo dice cuál.' }
}

/** Prueba la conexión SMTP y, si se pide, manda un correo de prueba. Para el panel de administración. */
export async function checkEmail(sendTo?: string): Promise<EmailCheck> {
  const host = process.env.SMTP_HOST
  const port = Number(process.env.SMTP_PORT || 587)
  const user = process.env.SMTP_USER
  const base = { host, port, user }
  if (!host) return { ok: false, message: 'Falta SMTP_HOST en Vercel: el correo no está configurado.', ...base }
  if (user && !process.env.SMTP_PASS) return { ok: false, message: 'Falta SMTP_PASS en Vercel.', ...base }
  const transport = getTransporter()
  if (!transport) return { ok: false, message: 'El correo no está configurado.', ...base }
  try {
    await transport.verify()
  } catch (error) {
    return { ok: false, ...explainSmtpError(error), ...base }
  }
  if (!sendTo) return { ok: true, message: 'Conexión con el servidor de correo correcta.', ...base }
  try {
    const from = process.env.EMAIL_FROM || `${BRAND.name} <no-responder@zerovisto.local>`
    await transport.sendMail({
      from,
      to: sendTo,
      subject: `Correo de prueba — ${BRAND.name}`,
      text: 'Si te llegó este correo, los avisos de ZeroVisto (recuperar contraseña, derivaciones, informe mensual) ya salen bien.',
      html: emailShell(
        'El correo funciona',
        'Si te llegó este correo, los avisos de ZeroVisto (recuperar contraseña, derivaciones, informe mensual) ya salen bien. Revisa que no haya caído en spam.',
        process.env.NEXT_PUBLIC_URL || 'https://zerovistochile.com',
        'Ir a ZeroVisto',
      ),
    })
    return { ok: true, message: `Conexión correcta y correo de prueba enviado a ${sendTo}. Revisa la bandeja (y spam).`, ...base }
  } catch (error) {
    return { ok: false, ...explainSmtpError(error), ...base }
  }
}
