/**
 * Cómo se le cuentan al agente los mensajes de WhatsApp que no son texto: ubicaciones, pedidos del
 * catálogo y reacciones. Antes se reducían a una etiqueta («una ubicación») y el agente no veía
 * la dirección ni las coordenadas.
 */

export interface InboundLocation {
  latitude?: number
  longitude?: number
  name?: string
  address?: string
}

export interface InboundOrder {
  catalog_id?: string
  text?: string
  product_items?: Array<{ product_retailer_id?: string; quantity?: number; item_price?: number; currency?: string }>
}

/** Reacciones que valen como un «sí» o un agradecimiento; las demás (😂, 😮…) no merecen respuesta. */
export const POSITIVE_REACTIONS = new Set(['👍', '👍🏻', '👍🏼', '👍🏽', '👍🏾', '👍🏿', '❤️', '❤', '🙏', '✅', '👌', '🙌', '😊', '😍', '💯'])

/** Una ubicación compartida: coordenadas, nombre y dirección si vienen, y un enlace al mapa. */
export function locationText(location: InboundLocation): string {
  const { latitude, longitude, name, address } = location
  const parts = [
    name ? `lugar: ${name.slice(0, 200)}` : '',
    address ? `dirección: ${address.slice(0, 300)}` : '',
    typeof latitude === 'number' && typeof longitude === 'number'
      ? `coordenadas: ${latitude}, ${longitude} (https://maps.google.com/?q=${latitude},${longitude})`
      : '',
  ].filter(Boolean)
  return `[El contacto compartió su ubicación${parts.length ? ' — ' + parts.join('; ') : ''}]`
}

/** Un pedido armado desde el catálogo de WhatsApp: ítems con su ID de producto, cantidad y precio. */
export function orderText(order: InboundOrder): string {
  const items = (order.product_items ?? [])
    .map((item) => {
      const price = typeof item.item_price === 'number' ? ` a ${item.item_price} ${item.currency ?? ''}`.trimEnd() : ''
      return `${item.quantity ?? 1} x ${item.product_retailer_id ?? 'producto'}${price}`
    })
    .join('; ')
  const note = order.text?.trim() ? ` — nota: ${order.text.trim().slice(0, 500)}` : ''
  return `[El contacto armó un pedido desde el catálogo de WhatsApp: ${items || 'sin ítems'}${note}]`
}

