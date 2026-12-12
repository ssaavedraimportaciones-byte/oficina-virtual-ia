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

## Revisión con capturas de agentsapp.ar (12-12-2026)

Lo que ya tenemos igual o mejor: respuestas con IA 24/7, ficha/resumen del contacto, notas de voz transcritas, lee imágenes (comprobantes, cartas), agente armado desde la web del negocio, seguimiento automático, carrito sin pagar, recordatorio de horas, Shopify/WooCommerce/Tiendanube/Jumpseller/Bsale, Google Calendar (suscripción .ics) y Google Sheets (=IMPORTDATA), Mercado Pago para cobrar en el chat.

Lo que nos falta, por impacto en ventas:

1. **Pipeline Kanban + etiquetas + vendedores**: Entrante → Calificado → Cotización/Hora agendada → Ganado/Perdido, vendedor asignado, filtros y "no leídos". Es su titular ("CRM con IA").
2. **Derivar a un vendedor con nombre** y avisarle por WhatsApp con el resumen; reparto por turnos o reglas.
3. **Canal de adquisición** ("¿cómo nos conociste?"): Instagram, Google, recomendación, web; gráfico por mes.
4. **Mismo número (coexistencia)**: el cliente sigue usando su app WhatsApp Business y el agente trabaja al lado (Embedded Signup de Meta con coexistencia).
5. **Plantillas de Meta + campañas masivas** con segmentos y métricas de entrega; seguimiento hasta 3 toques fuera de 24 h.
6. **Editar con IA**: corregir el agente describiendo el error o pegando una captura, con antes/después, prueba y versiones.
7. **Automatizaciones de tienda** por eventos de la tienda: compra confirmada, pendiente de transferencia, despacho con seguimiento, carrito abandonado de la web.
8. **Comentarios de Instagram** (responde en público y por DM).
9. **Modo call center** (colas, estados de operador, tablero en vivo) — para clientes grandes.
10. **Métricas en vivo** y burbuja de WhatsApp en la web del cliente.

## Herramientas que usan las empresas en Chile (para conectar)

| Rubro | Herramientas | Estado |
|---|---|---|
| Tienda online | Jumpseller, Shopify, WooCommerce, Tiendanube | ✅ conectadas |
| | VTEX (retail grande), Mercado Libre, Falabella Seller Center | Por hacer |
| Stock, boletas y ERP | Bsale | ✅ |
| | Defontana, Relbase, Obuma, Nubox, Laudus, Softland | Por hacer (Relbase y Obuma tienen API simple) |
| Pagos | Mercado Pago | ✅ |
| | Khipu (transferencia automática), Flow, Webpay (Transbank), Fintoc | Por hacer — Khipu/Flow elimina revisar comprobantes |
| Despachos | Shipit, Envíame, Blue Express, Chilexpress, Starken | Por hacer — "tu pedido va en camino" con seguimiento |
| Horas y salud/belleza | AgendaPro, Reservo, Medilink/Dentalink, Encuadrado | Por hacer — AgendaPro y Medilink son los más usados |
| Restaurantes | Toteat, Fudo, Justo, Meitre (reservas) | Por hacer |
| Inmobiliarias / automotoras | Portal Inmobiliario, Toctoc, Chileautos (leads) | Por hacer |
| CRM y oficina | HubSpot, Pipedrive, Zoho, Google Calendar (2 vías), Google Sheets | Sheets/Calendar por enlace ✅; 2 vías por hacer |
