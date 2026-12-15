import { describe, expect, it } from 'vitest'
import { explainSmtpError } from '../email'

describe('explainSmtpError', () => {
  it('un 535 de Zoho pide la contraseña de aplicación', () => {
    const r = explainSmtpError({ code: 'EAUTH', responseCode: 535, response: '535 Authentication Failed' })
    expect(r.message).toContain('contraseña específica de aplicación')
    expect(r.detail).toContain('535')
  })
  it('remitente rechazado apunta a EMAIL_FROM', () => {
    expect(explainSmtpError({ responseCode: 553, response: '553 Sender is not allowed to relay emails' }).message).toContain('EMAIL_FROM')
  })
  it('sin conexión apunta a host y puerto', () => {
    expect(explainSmtpError({ code: 'ETIMEDOUT', message: 'Connection timeout' }).message).toContain('SMTP_HOST')
  })
})
