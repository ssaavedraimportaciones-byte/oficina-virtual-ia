import { z } from 'zod'
import { normalizePhone } from './phone'

export const agentConfigSchema = z.object({
  agentName: z.string().min(1),
  businessName: z.string().min(1),
  industry: z.string().min(1),
  description: z.string().min(1),
  goals: z.string().min(1),
  tone: z.enum(['cercano', 'formal', 'directo']),
  channels: z.array(z.enum(['whatsapp', 'instagram', 'simulador'])).min(1),
})

/** Celular de avisos del dueño: vacío lo borra; si viene, queda normalizado (solo dígitos, con país). */
export const alertPhoneSchema = z
  .string()
  .trim()
  .max(25)
  .transform((value, ctx) => {
    if (value === '') return ''
    const phone = normalizePhone(value)
    if (!phone) ctx.addIssue({ code: 'custom', message: 'Teléfono inválido' })
    return phone ?? z.NEVER
  })

export const credentialsSchema = z.object({
  whatsappPhoneNumberId: z.string().nullable(),
  whatsappAccessToken: z.string().nullable(),
  instagramPageId: z.string().nullable(),
  instagramAccessToken: z.string().nullable(),
})
