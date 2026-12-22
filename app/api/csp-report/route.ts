import { NextRequest, NextResponse } from 'next/server'
import { clientIp, rateLimit } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

/**
 * Destino de los avisos de la política de contenido (Content-Security-Policy-Report-Only). Solo deja una línea
 * en los registros; sin sesión (lo manda el navegador), con tope de tamaño y de frecuencia para que nadie lo
 * use para llenar la base de datos ni los registros.
 */
export async function POST(request: NextRequest) {
  const limit = await rateLimit(`csp:${clientIp(request.headers)}`, 30, 60_000)
  if (!limit.allowed) return new NextResponse(null, { status: 429 })
  const text = (await request.text().catch(() => '')).slice(0, 4000)
  try {
    const report = (JSON.parse(text) as Record<string, Record<string, unknown>>)['csp-report'] ?? {}
    console.warn('[csp] bloquearía:', report['violated-directive'], report['blocked-uri'], 'en', report['document-uri'])
  } catch {
    // Un aviso mal formado no merece ni un error.
  }
  return new NextResponse(null, { status: 204 })
}
