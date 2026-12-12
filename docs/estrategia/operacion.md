# ZeroVisto: qué quedó operativo y qué falta encender (12-12-2026)

## Andando solo, sin que nadie lo toque

| Qué | Cómo corre | Estado |
|---|---|---|
| Agente en WhatsApp e Instagram | Webhook de Meta | Andando |
| Vencer pedidos impagos | Cron cada 10 min (pg_cron en Supabase → `/api/cron/seguimientos`) | Andando |
| Seguimiento automático | Mismo cron | **Apagado por negocio**: se activa en Panel → Seguimiento |
| Recordatorio de horas | Mismo cron | Encendido por defecto; fuera de 24 h necesita plantilla |
| Sincronizar tienda (stock y precios) | Mismo cron, 1 vez por hora por tienda | Se activa al conectar la tienda |
| Agenda en Google Calendar / planilla | Enlace privado | Se copia desde Panel → Integraciones |
| Tablero de ventas | El agente mueve las tarjetas solo | Andando |
| Cobro con Khipu (transferencia que se confirma sola) | Webhook firmado | Se activa en Catálogo y pedidos → Cobros |

## Lo que necesita una acción tuya (no se puede hacer por código)

1. **Plantillas de Meta.** Crear en Meta Business las tres plantillas que el panel
   te muestra con el texto exacto (Panel → Seguimiento → Escribir después de 24
   horas). Sin ellas: no hay recordatorio de horas agendadas con días de
   anticipación, ni aviso por WhatsApp al vendedor (sí por correo).
2. **Encender el seguimiento en cada negocio.** Viene apagado a propósito: son
   mensajes que salen a clientes reales. Hay que acordarlo con cada dueño y
   activarlo en su panel, eligiendo la espera según el rubro.
3. **Cobro de ZeroVisto.** Cargar el Access Token de producción de Mercado Pago
   empresa en Vercel (`MP_PLATFORM_ACCESS_TOKEN`) y elegir proveedor de factura
   electrónica (OpenFactura, LibreDTE, Bsale o SimpleAPI): todos piden el
   certificado digital de la empresa.
4. **Primera conexión real de tienda.** Cuando un cliente conecte Shopify o
   Bsale, revisar juntos que nombres, precios y stock lleguen bien.

## Lo que sigue, por impacto

1. Campañas con plantillas y segmentos (se cobra aparte: Meta cobra por mensaje).
3. Mismo número (coexistencia con la app de WhatsApp Business).
4. Shipit o Envíame: despacho con seguimiento para el cliente final.
5. AgendaPro y Medilink.
