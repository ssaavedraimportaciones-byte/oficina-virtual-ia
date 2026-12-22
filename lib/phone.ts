/**
 * Deja un teléfono como lo pide WhatsApp: solo dígitos con código de país. Un celular chileno
 * escrito sin el 56 (9 1234 5678) se completa. Devuelve null si no parece un número (E.164: 8 a 15 dígitos).
 */
export function normalizePhone(value: string): string | null {
  if (/[^\d\s()+.-]/.test(value)) return null
  let digits = value.replace(/\D/g, '')
  if (/^9\d{8}$/.test(digits)) digits = `56${digits}`
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null
}
