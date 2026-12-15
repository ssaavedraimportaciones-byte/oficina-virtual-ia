import { NextResponse } from 'next/server'
import { requirePlatformAdmin } from '@/lib/authz'
import { checkEmail } from '@/lib/email'

/** Prueba el correo (SMTP de Zoho) y manda un mensaje de prueba al administrador que lo pide. */
export async function POST() {
  const admin = await requirePlatformAdmin()
  if (admin instanceof NextResponse) return admin
  const result = await checkEmail(admin.email)
  if (!result.ok) console.error('[email-test]', result.message, result.detail ?? '')
  return NextResponse.json(result)
}
