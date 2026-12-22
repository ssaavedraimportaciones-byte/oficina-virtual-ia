# Auditoría de mercado y competencia — ZeroVisto

Fecha: 22 dic 2026. Método: búsquedas web + lectura de `lib/plans.ts` y `app/_landing/data.ts`.

**Límite importante:** no pude abrir las páginas de precios de los competidores (sin acceso a lectura directa de páginas, solo resultados de búsqueda). Casi todas las cifras vienen de blogs de comparación, y varios de esos blogs son **de competidores** (Aurora Inbox, Leadsales, Respond.io, Cliengo). Cada cifra lleva su fuente y nivel de confianza. Tipo de cambio de referencia: ≈ $935 CLP por USD (el usado por Duotach en sept 2026); es aproximado. Antes de usar cualquier cifra en ventas o en la landing, confírmala en la página oficial del competidor.

## 1. Lo nuestro (verificado en el repo)

| | ZeroVisto |
|---|---|
| Mensualidad | Básico $39.990 (1 agente) · Pro $89.990 (hasta 3) · Ilimitado $179.990 (4+). IVA incluido, en CLP |
| Puesta en marcha | $99.990 / $149.990 / $249.990, un pago, 3 cuotas con tarjeta |
| Incluye | Todas las funciones en todos los planes: agenda, pedidos, reservas con croquis, notas de voz, cobros (Mercado Pago, Khipu, comprobantes), seguimiento, campañas, tablero de ventas, informe mensual |
| Reglas | Sin permanencia, pausa hasta 3 meses/año sin cobro, factura electrónica, API oficial de Meta, derivación a humano |
| Meta | Se cobra directo en la cuenta del cliente, sin recargo nuestro (1.000 respuestas gratis por número; luego ≈ $17,66) |
| Canales | WhatsApp (+ notas de voz). En la landing no aparecen Instagram, Messenger ni chat web |
| Integraciones | Shopify, Jumpseller, WooCommerce, Tiendanube, Bsale, Google Calendar/Sheets, AgendaPro |
| Prueba / garantía | La landing ofrece demo en el WhatsApp del visitante; **no hay prueba gratis ni garantía de devolución** |
| Prueba social | **No hay testimonios, casos reales ni reseñas** en la landing (solo un caso ficticio, «Uñas Bella») |

Equivalente en USD del plan Básico: ≈ US$43/mes + ≈ US$107 de puesta en marcha.

## 2. Tabla comparativa

Precios en USD salvo que se indique. «A/F» = anual / facturación mensual.

| Competidor | Precio publicado o reportado | Modelo de cobro | A quién apunta | Posicionamiento | Confianza del dato |
|---|---|---|---|---|---|
| **Vambe** (Chile) | Entrada ≈ US$413/mes + ≈ US$600 de implementación (≈ $386.000/mes + $560.000). Excedente ≈ US$0,40 por conversación. El plan de entrada solo con Gemini 2.5 Flash; GPT/Claude en planes superiores | Plan + implementación obligatoria + excedente | Equipos de ventas medianos y grandes. Más de 1.700–2.000 clientes (Chile/México) | «Agentes de IA para triplicar citas de venta», «10x más capacidad, +30% conversión». Ventas, preventa, postventa; WhatsApp, Instagram, Messenger, llamadas IA, correo. Crear el agente desde la URL del sitio | **Baja-media**: precio viene de Aurora Inbox (competidor, página revisada el 15 may 2026). Vambe no muestra montos en lo que pude ver |
| **Treble.ai** | Sin precio público; demo comercial. Cifras sueltas: «desde US$99/mes» (listado G2) y «US$500/mes» (Dupple), sin verificar. Free: 5 conversaciones | Plan negociado + tarifa Meta por conversación aparte | Empresas medianas, HubSpot, LatAm (Chile incluido) | Plataforma de mensajería y chatbot con IA | **Baja** |
| **LeadSales** (México) | Básico US$97 (QR, sin API, sin IA) · Profesional ≈ US$133 (API) · Avanzado sin dato. **Lead Agent (IA) desde US$87/mes extra**, 30 días de prueba | Plan + IA aparte + saldo mensual para campañas (US$10–20) | Pymes que venden por WhatsApp, México/LatAm | «Atiende más clientes sin contratar más gente» | **Media**: el precio del agente viene de su propia página; los planes, de Aurora Inbox |
| **Wati** | Growth US$59 · Pro US$119 · Business custom (anual). Mensual: 69 / 149 / 349. Chatbot incluido por sesiones (1.000/2.000/5.000). **Agente IA (Astra) aparte**: ≈ US$99 (Pro) a US$399 (Business). Recargo por mensaje de Meta ≈ 1,6× (marketing) y 1,8× (utilidad) | Plan + IA + **recargo sobre Meta** | Pymes globales | Plataforma de chatbot y bandeja | **Media**: fuentes concuerdan en el orden de magnitud; difieren en cifras exactas (eesel, Spur, YCloud, Guía de Software) |
| **Respond.io** | Desde US$79/mes (anual, revisado 17 dic 2026) o US$99 (G2, Starter) | Por contactos activos (MAC) + Meta | Pymes y medianas, multicanal | «Paga solo por los contactos con los que hablas» | **Media** |
| **Kommo** | US$25 / 35 / 45 por usuario (fuera de México). Agentes IA desde el nivel Avanzado | Por usuario | Equipos de venta, CRM | CRM de mensajería | **Baja-media** (fuente: Aurora Inbox, 20 nov 2026) |
| **Landbot** | Gratis (100 chats) · Starter €40 · WhatsApp Pro €200 | Por chats | Pymes, constructor sin código | Constructor de chatbots | **Media** (dos fuentes difieren: €40 vs US$45) |
| **ManyChat** | No verificado | Por contactos activos al mes | Creadores, ecommerce, Instagram | Automatización sin código | **Baja** |
| **Cliengo** | Plan gratis; montos no verificados. IA en planes básicos según un comparador | Plan | Pymes LatAm | «Agente IA + CRM + Click to WhatsApp Ads» | **Baja** |
| **Botmaker** | Sin precio público; demo. Una fuente lo ve como operación empresarial, otra con buena adopción pyme (el costo sube al sumar usuarios) | Cotización | Medianas/grandes LatAm | Multicanal con equipo técnico | **Baja** |
| **Zenvia** | Nivel gratis; ≈ US$130/mes «Specialist» para IA generativa | Plan | Medianas, paga en pesos | Comunicación omnicanal | **Baja** (un solo comparador) |
| **Yalo, Aivo** | Sin precios; presupuestos empresariales | Cotización | Grandes empresas, sectores regulados | Comercio conversacional empresarial | **Media** (coinciden en que no son para pymes) |
| **AgendaPro** (Chile) | Planes Individual, Básico, Premium, Pro; «desde US$55/mes» solo en la página en inglés. IA (**AlexIA**, Sofía, Julia) se vende **como complemento aparte**, sin precio visible. 14 días de prueba. Premium Chile: 100 recordatorios WhatsApp gratis; en inglés: 50 gratis y US$7 por 50 extra | Software + complemento IA + mensajes | Salud, belleza, servicios con agenda | AlexIA: responde WhatsApp, Messenger, Instagram y llamadas, agenda con la disponibilidad real | **Baja** en precio, **alta** en funciones |
| **Reservo** (Chile) | No verificado | — | Clínicas y servicios | Software de agenda; en lo que encontré, recordatorios por WhatsApp, **sin agente de IA** | **Media** |
| **mIAgenda** | No verificado | — | Clínicas | Agente que agenda directo en Medilink, Dentalink o Google Calendar | **Baja** (páginas del propio vendedor) |
| **Meta Business Agent** (nativo) | Prueba gratis con límite; planes de pago «Meta One» en pruebas limitadas | Meta | Pymes que usan la app WhatsApp Business | Responde horarios, ubicación, productos, precios, pagos y envíos | **Alta** en que existe (Meta); **no confirmado que esté disponible en Chile**: se revisa en la app, Ajustes > Suscripciones |
| **Agentes a medida (Chile)** | $1,5 a $10 millones de implementación (Ecosistema Startup). Duotach: US$1.800 fijos + desde US$200/mes. Chattigo: chatbot simple desde $30.000/mes | Proyecto + mensualidad | Empresas con integraciones complejas | Desarrollo a medida | **Media** (precios de proveedores que venden el servicio) |

### Quejas y reseñas (lo poco que encontré)
- **Vambe:** Capterra muestra 91% de reseñas de 4+ estrellas (actualizada 13 mar 2026); otra fuente dice que no hay reseñas publicadas; no encontré quejas concretas. No hay base para decir que tiene un punto débil de servicio.
- **Treble:** una reseña en G2 (3,0) critica lentitud y errores al enviar plantillas; otra página de G2 muestra 6 reseñas con 4,6 que elogian la facilidad de uso. Una fuente comenta que los precios por agente se consideran altos, sin citar quién.
- **Wati:** la queja estructural documentada por comparadores es el recargo sobre las tarifas de Meta y la IA cobrada aparte.
- **Resto:** no encontré reseñas utilizables. No inventé ninguna.

## 3. Dónde estamos mejor y dónde peor

**Mejor (verificable):**
1. **Precio de entrada.** Con ≈ US$43/mes, un agente de IA completo cuesta una fracción de Vambe (≈ US$413) o de LeadSales con IA (≈ US$180–220 entre plan y agente). Solo Kommo, Landbot o Respond.io tienen listas de entrada parecidas, pero sin agente de IA que agende, tome pedidos y cobre.
2. **Todo incluido y en pesos.** Una mensualidad plana en CLP con IVA y factura. La mayoría cobra en USD y separa plan, IA, mensajes y excedentes.
3. **Meta sin recargo.** Wati recarga 1,6–1,8× sobre Meta; nosotros no. Con el cobro de Meta en Chile desde el 1 oct 2026 (≈ US$0,020 por respuesta de servicio, hasta ≈ 25 veces la tarifa de Colombia según g5noticias; Mercately y Sleekflow citan cifras algo distintas), esto es un argumento real de transparencia.
4. **Condiciones de contrato.** Sin permanencia, pausa en temporada baja, cuotas. No encontré a nadie que ofrezca pausa; sin embargo, no pude revisar las condiciones de todos.
5. **Rubro restaurante/delivery.** Reservas con croquis, pedidos, cobro y aviso a cocina. En lo que busqué, los competidores se enfocan en ventas/CRM (Vambe, LeadSales, Respond.io) o en agenda de salud (AgendaPro, mIAgenda). No encontré uno específico para restaurantes, pero tampoco hice una búsqueda exhaustiva del rubro.

**Peor:**
1. **Un solo canal.** Vambe, AgendaPro (AlexIA), Cliengo, Respond.io y ManyChat atienden también Instagram y Messenger. Para emprendedoras que venden por Instagram esto pesa.
2. **Sin prueba gratis ni garantía.** AgendaPro da 14 días, LeadSales 30 días del agente, Cliengo plan gratis, Treble 5 conversaciones. Nosotros pedimos $99.990 antes de que el cliente vea nada propio.
3. **Cero prueba social.** Ni un testimonio ni una cifra de clientes reales. Vambe publica «más de 2.000 empresas».
4. **No es autoservicio.** La puesta en marcha depende de nosotros («pocos días»). Eso limita cuántos clientes podemos sumar por semana; los competidores permiten autoactivarse.
5. **Integraciones de salud.** Vambe lista Dentalink, Medilink, Reservo y AgendaPro; mIAgenda trabaja con Medilink y Dentalink. Nosotros solo AgendaPro.
6. **Sin gancho anual.** Wati, Respond.io y otros publican precio anual con descuento.

## 4. Huecos de mercado que podemos ocupar

1. **El agente «completo» para pymes en pesos, con factura y sin sorpresas.** Entre el chatbot simple (desde ≈ $30.000, según Chattigo) y las plataformas en USD de US$400 o más, hay poca oferta con precio público, todo incluido y en CLP.
2. **Servicios con agenda que no usan AgendaPro** (peluquerías, uñas, talleres, consultas). La IA de AgendaPro solo sirve a quien ya paga AgendaPro; Vambe apunta a equipos de venta. Nosotros agendamos de forma nativa y con Google Calendar.
3. **Restaurantes, food trucks y delivery.** Pedidos, mesas con croquis y cobro por chat en un solo agente (a verificar con una búsqueda más profunda del rubro).
4. **Transparencia con el costo de Meta.** Calculadora honesta: cuántas respuestas, cuánto paga a Meta, cuánto a nosotros. Los competidores lo esconden o lo recargan.
5. **Respuesta al agente gratis de Meta.** Es la amenaza de la gama baja: si Meta Business Agent llega a Chile con su tramo gratis, el cliente más pequeño dudará de pagar. Nuestro terreno defendible es lo que Meta no hace según lo publicado: agenda y pedidos reales, cobros, integraciones con tiendas, derivación y puesta en marcha a mano.

## 5. Mejoras priorizadas (impacto / esfuerzo)

### Mensaje de landing
| # | Mejora | Impacto | Esfuerzo |
|---|---|---|---|
| 1 | Sección «Cuánto cuesta de verdad» con comparación honesta: precio en CLP, todo incluido, Meta a costo, comparado con el costo típico de alternativas (ej. «plataformas de US$400+ con implementación aparte»). Citar fuentes con fecha y sin nombrar marcas sin respaldo | Alto | Bajo |
| 2 | Prueba social real: 2–3 casos con número (tiempo de respuesta, horas agendadas, pedidos). Si aún no hay clientes que lo autoricen, ofrecer un piloto con descuento a cambio del caso | Alto | Bajo (depende de conseguir clientes) |
| 3 | Reducir el riesgo percibido: garantía («si en 30 días no te convence, te devolvemos la puesta en marcha») o primer mes gratis | Alto | Bajo (decisión comercial) |
| 4 | Aviso sobre Meta Business Agent en el FAQ: qué hace y qué no, y por qué elegirnos | Medio | Bajo |

### Precio
| # | Mejora | Impacto | Esfuerzo |
|---|---|---|---|
| 5 | Descuento por pago anual (por ejemplo 2 meses gratis) | Medio | Bajo |
| 6 | Decidir el plan Inicial ($29.000, hoy apagado con `PLAN_INICIAL_ON = false`): con la puesta en marcha de $99.990 deja de ser «barato». Probar un Inicial con puesta en marcha menor o autoservicio | Alto | Medio |
| 7 | Mostrar en la calculadora el costo equivalente de alternativas (marcado como estimado y con fecha) | Medio | Bajo |

### Producto
| # | Mejora | Impacto | Esfuerzo |
|---|---|---|---|
| 8 | Instagram DM y chat web (misma plataforma de Meta; el resto de los competidores ya lo tiene) | Alto | Medio-alto |
| 9 | Integración con Medilink y Dentalink (salud; hoy solo AgendaPro) | Alto en clínicas | Medio |
| 10 | Autoactivación del cliente con asistente guiado (menos trabajo manual por cliente) | Alto a escala | Alto |
| 11 | Seguir de cerca Meta Business Agent y Meta One: revisar cada trimestre si llegó a Chile | Defensivo | Bajo |

## 6. Datos que no pude verificar (hacer antes de usar en ventas)
- Precios oficiales de Vambe, Treble, Cliengo, Botmaker, ManyChat, Zenvia y de AlexIA/AgendaPro en Chile (las páginas no se pudieron leer; ver solo comparadores).
- Si Reservo tiene IA propia hoy.
- Disponibilidad real de Meta Business Agent en Chile.
- Tarifa exacta de Meta para Chile: las fuentes difieren (US$0,020 vs 0,023, según Mercately y Sleekflow). Nuestra constante `META_REPLY_CLP = 17,66` debe contrastarse con la tabla oficial de Meta; Meta solo actualiza tarifas el 1 de enero, abril, julio y octubre, así que la próxima revisión es el 1 ene 2027.
- Si algún competidor ofrece pausa de plan: no lo encontré, pero no revisé sus condiciones de contrato.
- La nueva ley chilena de datos personales (Ley 21.719) puede ser un argumento de venta para salud y servicios profesionales; no la verifiqué en esta búsqueda, conviene confirmar su vigencia antes de mencionarla.

## Fuentes (resultados de búsqueda, consultados el 22 dic 2026)
- Vambe: [df.cl](https://www.df.cl/df-lab/innovacion-y-startups/vambe-startup-que-automatiza-canales-de-comunicacion-entre-empresas-y), [Aurora Inbox vs Vambe](https://www.aurorainbox.com/aurora-vs-vambe/), [Capterra](https://www.capterra.com/p/10035520/Vambe/reviews/), [vambe.ai](https://vambe.ai/more-capacity), [Ecosistema Startup](https://ecosistemastartup.com/vambe-agentes-de-ia-para-triplicar-citas-de-venta/)
- LeadSales: [precios](https://leadsales.io/precios/), [Lead Agent](https://leadsales.io/lead-agent/), [Aurora Inbox](https://www.aurorainbox.com/alternativas-a-leadsales/)
- Treble: [G2](https://www.g2.com/products/treble-ai/reviews), [Hackceleration](https://hackceleration.com/es/labs/resena/treble), [Dupple](https://dupple.com/tools/trebleai)
- Wati: [eesel](https://www.eesel.ai/es/blog/wati-pricing), [Spur](https://www.spurnow.com/es/compare/wati-pricing), [Guía de Software](https://www.guiadesoftware.com/software/wati)
- Respond.io y Kommo: [respond.io](https://respond.io/es/blog/kommo-alternative), [Aurora Inbox](https://www.aurorainbox.com/pt/?p=39566)
- Landbot, ManyChat, Zenvia, Yalo, Aivo: [Rework](https://resources.rework.com/es/tools/ai-agents/best-ai-agents-for-whatsapp-2026), [Pushwoosh](https://www.pushwoosh.com/es/blog/manychat-alternatives/), [marketingdirecto](https://www.marketingdirecto.com/digital-general/digital/top-5-plataformas-chatbots-whatsapp-2026)
- AgendaPro: [planes Chile](https://agendapro.com/cl/planes-int), [AlexIA salud](https://agendapro.com/cl/empleados-ia/salud), [IA para agendar](https://agendapro.com/es/ia-para-agendar-citas)
- Reservo y mIAgenda: [Medesk](https://www.medesk.net/es/blog/reservo-review/), [Capterra mIAgenda](https://www.capterra.com/p/10047825/mIAgenda/), [Respond.io clínicas](https://respond.io/es/blog/ai-agents-for-clinics-latin-america)
- Meta: [Meta Business Agent](https://faq.whatsapp.com/291930066973116/?locale=es_LA), [Meta One](https://faq.whatsapp.com/2112106596314330/?locale=es_LA)
- Tarifas Meta en Chile: [g5noticias](https://g5noticias.cl/2026/10/15/atender-clientes-por-whatsapp-ahora-cuesta-hasta-25-veces-mas-en-chile-que-en-colombia-las-pymes-buscan-reducir-gastos-con-ia/), [Mercately](https://blog.mercately.com/?p=30248), [Sleekflow](https://help.sleekflow.io/es_/pricing)
- Costos de agentes en Chile: [Ecosistema Startup](https://ecosistemastartup.com/agentes-ia-en-chile-2026-costos-desde-5-000-usd/), [Duotach](https://duotach.com/blog/mejores-chatbots-whatsapp-chile), [Chattigo](https://blog.chattigo.com/whatsapp-business/c%C3%B3mo-puedo-contratar-un-servicio-de-chatbot-para-whatsapp-business-en-chile)
