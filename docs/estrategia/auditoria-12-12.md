# Auditoría ZeroVisto — 12-12-2026

Revisión de errores, seguridad, base de datos, concurrencia (20 clientes a la
vez), servidor y landing. Hecha contra producción real.

## Resumen en una línea

El sistema **aguanta 20 clientes usándolo al mismo tiempo** con la
infraestructura actual, sin cambios de código. Hay **un problema real que
arreglar hoy** (el correo está caído) y dos decisiones de plan de servicio que
conviene tomar antes de vender en serio. 587 pruebas automáticas pasan.

## 1. Errores en producción (últimos 7 días)

Vercel registró **un solo tipo de error** en toda la semana:

- **El correo no se está enviando.** Zoho rechaza el login con `554 5.7.8
  Access Restricted` (3 veces). Afecta los avisos al dueño: conversación nueva,
  derivación a una persona, pago por revisar, cupo agotado. **No rompe el
  agente** (está hecho a prueba de fallos: el cliente igual recibe respuesta),
  pero el dueño no se entera por correo de lo que pasa.
  - Causa: Zoho restringió el envío SMTP de la cuenta. Se arregla en el panel de
    Zoho (habilitar IMAP/SMTP y usar una contraseña de aplicación), no en el
    código. Mientras tanto, los avisos importantes igual se ven en el panel.

Ningún otro error. Nada en las rutas de pagos, webhooks, agente ni tablero.

## 2. Seguridad

- Supabase no reporta ninguna alerta de seguridad.
- La autorización es por capa de aplicación (`requireBusinessAccess` en cada
  ruta), probada con 20+ tests de aislamiento entre empresas: una empresa no
  puede ver ni tocar datos de otra.
- Las claves de cada negocio (WhatsApp, Mercado Pago, Khipu) se guardan
  cifradas; nunca vuelven al panel.
- Los webhooks de pago verifican firma (Meta HMAC, Khipu HMAC, Mercado Pago por
  reconsulta): un aviso falso no marca nada como pagado.
- Pendiente menor: `WHATSAPP_VERIFY_TOKEN` figura como "readable-secret" en
  Vercel (quedó como variable normal, no sensible). No es grave (es solo el
  token de verificación del webhook, no da acceso a nada), pero conviene
  recrearla como "sensitive".

## 3. Base de datos

- Postgres 17 en Supabase, región São Paulo (sa-east-1), cerca de Chile.
- Sin consultas lentas ni índices faltantes. Hay 29 índices "sin uso", pero es
  normal: todavía no hay tráfico; están bien puestos para cuando lo haya.
- Las operaciones de plata y agenda usan bloqueos por fila (`updateMany` con
  guardas): dos procesos a la vez no pueden cobrar dos veces, agendar la misma
  hora, ni confirmar un pago repetido.

## 4. ¿Aguanta 20 clientes a la vez?

**Sí.** Puntos revisados:

- **Conexiones a la base.** La app usa el *pool transaccional* de Supabase
  (pgbouncer), no conexiones directas, con una conexión por instancia. El pool
  multiplexa: 20 clientes (o 100) se reparten sobre pocas conexiones reales. El
  límite de 60 conexiones directas no se toca.
- **El servidor escala solo.** Vercel levanta una función por pedido; 20
  mensajes simultáneos son 20 funciones en paralelo, sin cola.
- **Los webhooks responden al instante.** Al agente le llega el mensaje, se
  responde 200 a Meta de inmediato y el trabajo pesado (leer, pensar, contestar)
  corre en segundo plano. Meta no reintenta ni se satura.
- **No se procesa dos veces.** Cada mensaje entra una sola vez (id único); los
  reintentos de Meta se descartan solos.
- **Robustez agregada hoy:** el agente (Anthropic) ahora tiene tope de 30 s y un
  reintento, para que bajo carga un pedido colgado no ocupe la función hasta el
  tope. Las tareas del cron quedaron aisladas: si una falla, las otras corren.

**El verdadero cuello de botella no es el servidor, es la IA.** 20 clientes con
clientes escribiendo a la vez pueden ser 30–40 llamadas al modelo por minuto.
Eso depende del límite de tu cuenta de Anthropic/OpenAI. Con el plan básico de
Anthropic (nivel 1) podrías ver demoras o errores 429 en picos; con nivel 2+ se
resuelve. Es cosa de subir de nivel en la cuenta del modelo, no de código.

## 5. El servidor que necesitamos

Hoy todo corre en planes gratuitos. Para 20 clientes **pagando**, lo mínimo
sano:

| Servicio | Hoy | Recomendado | Por qué |
|---|---|---|---|
| **Vercel** | Hobby (gratis) | **Pro · USD 20/mes** | El plan gratis prohíbe uso comercial; Pro lo habilita y da más tiempo de ejecución y métricas. |
| **Supabase** | Free | **Pro · USD 25/mes** | El gratis se pausa tras una semana sin uso (ya pasó una vez y cayó el sitio), tiene 500 MB y poca CPU. Pro quita la pausa, da respaldos diarios y aguanta el tráfico. |
| **Anthropic/OpenAI** | Según uso | Subir a **nivel 2+** | Evita errores 429 en picos de muchos clientes a la vez. Se paga por uso. |
| **Zoho correo** | Restringido | Reactivar SMTP | Arreglar el 554 para que vuelvan los avisos. |

Total fijo: **~USD 45/mes** (Vercel + Supabase) más el uso de IA y los mensajes
de WhatsApp que cobra Meta. Con 20 clientes pagando mensualidad, se cubre de
sobra. No hace falta un servidor dedicado ni Kubernetes: la arquitectura
serverless escala sola; lo que se paga es el plan, no fierros.

## 6. Landing y visuales

- **Carga liviana:** la portada pesa 125 kB de JavaScript inicial. La ciudad 3D
  (Three.js, pesada) se carga aparte y solo si el dispositivo la soporta: quien
  entra ve el contenido al tiro.
- La portada es estática y se sirve desde la CDN de Vercel: 20 o 20.000
  visitantes a la vez da lo mismo, no toca el servidor.
- Tiempo de respuesta medido hoy: portada ~1.0 s, health ~2.3 s. Bien.
- La ciudad 3D es exigente en celulares viejos; ya tiene un "gobernador" de
  calidad que baja detalle si el equipo no da. En un gama baja igual puede
  sentirse pesada: es la decisión de tener una portada con escena 3D. El resto
  del sitio (texto, precios, preguntas, pie) funciona sin la escena.

## Qué hacer, en orden

1. **Reactivar el correo en Zoho** (habilitar SMTP + contraseña de aplicación).
   Es el único error vivo.
2. **Subir Vercel a Pro y Supabase a Pro** antes de sumar clientes de pago.
3. **Subir de nivel la cuenta de Anthropic/OpenAI** cuando haya varios clientes
   activos a la vez.
4. Recrear `WHATSAPP_VERIFY_TOKEN` como variable "sensitive" (cosmético).
