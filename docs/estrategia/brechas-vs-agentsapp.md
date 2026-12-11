# ZeroVisto vs agentsapp.ar — brechas y plan (dic 2026)

Fuente: lectura de agentsapp.ar (home, precios, integraciones, industrias) el 11-12-2026.

## Lo que ellos tienen y nosotros no (o a medias)

| Capacidad | agentsapp | ZeroVisto hoy | Prioridad |
|---|---|---|---|
| Seguimiento automático a quien no cerró | Hasta 3 mensajes | **Listo (11-12):** 1 retomada por conversación, dentro de 24 h, el modelo decide si corresponde | ✅ |
| Carrito abandonado / pedido sin pagar | Sí (tienda online) | **Listo:** recordatorio con link de pago antes de que se libere | ✅ |
| Confirmación y recordatorio de citas | Sí | **Listo:** 24–2 h antes, dentro de la ventana de 24 h | ✅ |
| Seguimiento fuera de 24 h (plantillas Meta) | Sí | No | **Alta** — necesario para recordar citas agendadas con días de anticipación y reactivar clientes |
| Campañas masivas con plantillas y segmentos | Sí, con métricas | No | **Alta** — se cobra aparte (Meta cobra por mensaje de marketing) |
| CRM / pipeline Kanban con vendedores | Sí | Conversaciones + notas + estado | Media |
| Reparto a vendedores con aviso por WhatsApp | Sí | Derivación a humano, sin reparto | Media |
| "Editar con IA" (corregir el agente hablándole) | Sí, con versiones | No | Media — ahorra soporte nuestro |
| Comentarios de Instagram (público + DM) | Sí | Solo DM | Media |
| Modo call center (cola, estados de operador) | Sí | No | Baja (empresas grandes) |
| Mismo número (coexistencia con app WhatsApp Business) | Sí | Hay que evaluarlo por cliente | Media |
| Integraciones | Google Calendar, Sheets, Shopify, Tiendanube, WooCommerce, HubSpot, Cal.com, Mercado Pago | WooCommerce, Jumpseller, Mercado Pago (cobro del cliente final) | **Alta**: Google Calendar y Shopify primero |
| Prueba gratis 3 días | Sí | No (decisión nuestra: implementación pagada) | Mantener |

## Lo que nosotros tenemos y ellos no muestran

Cocina con tickets, inventario y costos por receta, mesas y plano del local, verificación de comprobantes de transferencia (lectura del comprobante + código repetido), ofertas del día, voz chilena (sin voseo), soporte local en Chile, factura chilena. **Ese es el discurso: ellos son un CRM genérico argentino; nosotros operamos el negocio chileno completo.**

## Orden de construcción propuesto

1. ~~Seguimiento automático, carrito sin pagar, recordatorio de horas~~ (hecho).
2. **Plantillas de Meta**: crear/aprobar desde el panel y usarlas para recordatorios fuera de 24 h y reactivación ("hace 30 días que no pides").
3. **Google Calendar**: la agenda de ZeroVisto se refleja en el calendario del dueño y bloquea horas ocupadas (OAuth de Google).
4. **Shopify** (y Tiendanube): catálogo y stock sincronizados, carrito abandonado real de la tienda web por WhatsApp.
5. **Campañas** con segmentos (clientes que compraron X, inactivos 30 días) — producto adicional con cobro por envío.
6. "Editar con IA" y reparto a vendedores.

## Cobro de ZeroVisto: Mercado Pago empresa + factura

**Mercado Pago (cuenta empresa):**
- Mensualidad → *suscripción* de Mercado Pago (preapproval): el cliente autoriza una vez con tarjeta y se cobra solo cada mes.
- Implementación → *link de pago* único (preference).
- Webhook de Mercado Pago → activa el plan, registra el pago y marca la implementación pagada (`setupFeePaidAt`). Reemplaza a Stripe (que en Chile complica el cobro en CLP).
- Lo que necesitamos: el **Access Token de producción** de la cuenta empresa, cargado por ti directo en Vercel (variable `MP_PLATFORM_ACCESS_TOKEN`), y la clave secreta de webhooks (`MP_WEBHOOK_SECRET`). Nunca por el chat.

**Factura electrónica (SII):**
- El sistema gratuito del SII no tiene API: para que la factura salga sola con cada pago hay que usar un proveedor de DTE con API (ej. OpenFactura de Haulmer, LibreDTE, Bsale, SimpleAPI). Todos piden el **certificado digital** de la empresa y la autorización de folios (CAF).
- Flujo: pago aprobado en Mercado Pago → se emite la factura afecta (neto + 19 % IVA) al RUT del cliente → PDF por correo y queda en el panel (`Invoice.folio`, `siiStatus` ya existen en la base).
- Mientras se elige proveedor: se factura a mano en el SII; el panel ya registra cada pago.
