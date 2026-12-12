import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getKhipuPayment, parseKhipuNotification, verifyKhipuSignature } from '@/lib/khipu'
import { confirmPayment, getKhipuKeys } from '@/lib/payments'

/**
 * Aviso de Khipu de que una transferencia quedó conciliada: la plata llegó
 * de verdad a la cuenta del negocio.
 *
 * Nada se marca pagado por el solo hecho de que llegue un aviso:
 *  1. El cuerpo tiene que venir firmado con el secreto del comercio (HMAC).
 *  2. Se vuelve a consultar el pago a Khipu con la clave del negocio.
 *  3. El monto tiene que alcanzar el total del pedido.
 *
 * Khipu reintenta hasta por dos días mientras no reciba 200, así que un aviso
 * que no nos sirve igual se responde 200: solo los errores nuestros devuelven
 * 500 para que reintente.
 */
export async function POST(request: NextRequest) {
  // El cuerpo se lee crudo: reordenar o reformatear el JSON rompe la firma.
  const raw = await request.text()
  const notification = parseKhipuNotification(raw)
  if (!notification) return NextResponse.json({ ok: true })

  try {
    const order = await prisma.order.findUnique({
      where: { id: notification.transactionId },
      select: { id: true, businessId: true, total: true, paymentStatus: true },
    })
    if (!order) return NextResponse.json({ ok: true })
    if (order.paymentStatus === 'pagado') return NextResponse.json({ ok: true })

    const keys = await getKhipuKeys(order.businessId)
    if (!keys) return NextResponse.json({ ok: true })

    if (!verifyKhipuSignature(raw, request.headers.get('x-khipu-signature'), keys.secret)) {
      console.error('[khipu] aviso con firma inválida para el pedido', order.id)
      return NextResponse.json({ ok: true })
    }

    const payment = await getKhipuPayment(keys.apiKey, notification.paymentId)
    if (!payment || payment.status !== 'done') return NextResponse.json({ ok: true })
    if (payment.transactionId !== order.id || payment.amount < order.total) {
      console.error('[khipu] pago confirmado que no calza con el pedido', order.id)
      return NextResponse.json({ ok: true })
    }

    await confirmPayment(order.id, 'khipu')
  } catch (error) {
    console.error('[khipu] no se pudo procesar el aviso:', error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
