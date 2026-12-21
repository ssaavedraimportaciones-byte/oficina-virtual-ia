import Link from 'next/link'
import { BRAND } from '@/lib/brand'
import { COMPANY, COMPANY_PHONE_URL, COMPANY_SALES_LIVE, COMPANY_SALES_WHATSAPP, COMPANY_WHATSAPP_URL } from '@/lib/legal'
import Foreground from './_landing/Foreground'
import Motion from './_landing/Motion'
import Nav from './_landing/Nav'
import Pointer from './_landing/Pointer'
import Preloader from './_landing/Preloader'
import Rail from './_landing/Rail'
import Stage, { SplitWords } from './_landing/Stage'
import StaticStory from './_landing/Static'
import World from './_landing/World'
import Ahorro from './_landing/Ahorro'
import Mesas from './_landing/Mesas'
import Demo from './_landing/Demo'
import Ticker from './_landing/Ticker'
import Icon from './_landing/Icon'
import Fab from './_landing/Fab'
import Precios from './_landing/Precios'
import Solicitar, { type SolicitarPlan } from './_landing/Solicitar'
import { BUSINESS_LIMIT, OFFERED_PLANS, PLAN_LABEL, PLAN_MONTHLY_CLP, SETUP_FEE_BY_PLAN } from '@/lib/plans'
import { CasoPhone, CasoSteps } from './_landing/CasoParts'
import { CASES, FACTS, FAQ, GUARDRAILS, INTEGRATIONS, LOSS_CAUSES, LOSS_FIX, MULTI, STEPS, STREET } from './_landing/data'
import '@fontsource-variable/geist/index.css'
import '@fontsource-variable/bricolage-grotesque/opsz.css'
// Solo para los letreros pintados del mundo 3D (el texto de la página usa Geist)
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/fraunces/index.css'
import '@fontsource-variable/fraunces/wght-italic.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import './_landing/landing.css'

const pad = (n: number) => String(n).padStart(2, '0')

function SectionHead({ id, n, label, title, intro, accent = [], breakAfter = [], big = false }: { id: string; n?: string; label: string; title: string; intro?: string; accent?: number[]; breakAfter?: number[]; big?: boolean }) {
  return (
    <header className={`zv-head${big ? ' zv-head--big' : ''}`} data-reveal>
      <p className="zv-label" data-reveal-item>
        {n && <><span>{n}</span> — </>}
        {label}
      </p>
      <h2 id={id} className={`zv-h2${big ? ' zv-h2--case' : ''}`}>
        <SplitWords text={title} accent={accent} breakAfter={breakAfter} />
      </h2>
      {intro && (
        <p className="zv-intro" data-reveal-item>
          {intro}
        </p>
      )}
    </header>
  )
}

function Hero() {
  return (
    <section id="inicio" className="zv-hero" data-hero data-section="inicio" aria-labelledby="zv-hero-title">
      <div className="zv-hero-in" data-hero-content>
        <div className="zv-hero-grid">
          <div className="zv-hero-main">
            <p className="zv-label zv-hero-k">
              Atención con IA para WhatsApp
            </p>
            <h1 id="zv-hero-title" className="zv-h1">
              <SplitWords text="Tu negocio sigue vendiendo y agendando, aunque tú ya cerraste." accent={[3, 5]} breakAfter={[5]} />
            </h1>
          </div>
          <div className="zv-hero-side">
            <p className="zv-lead">
              Tu WhatsApp contesta en segundos, <strong>24/7</strong>, también los audios: agenda horas, reserva mesas,
              toma pedidos y resuelve dudas por ti, y mejora cada semana con lo que aprende de tu negocio.
            </p>
            <div className="zv-cta-row">
              <a href="#demo" className="zv-btn" data-magnetic data-cursor="Probar">
                Pruébalo en tu WhatsApp <span aria-hidden="true">↓</span>
              </a>
              <a href="#precios" className="zv-btn zv-btn--ghost" data-magnetic data-cursor="Ver">
                Ver precios
              </a>
            </div>
          </div>
        </div>
        <dl className="zv-facts">
          {FACTS.map((f) => (
            <div key={f.label} className="zv-fact">
              <dt>{f.value}</dt>
              <dd>{f.label}</dd>
            </div>
          ))}
        </dl>
        <p className="zv-cue" aria-hidden="true">
          <i /> Baja: empieza la noche
        </p>
      </div>
    </section>
  )
}

/**
 * El porqué, antes de la demo y de la noche: el cliente que no recibe respuesta
 * (por lentitud o por horario) se va con otro, y el agente lo evita atendiendo 24/7.
 */
function Porque() {
  return (
    <section id="porque" className="zv-sec zv-porque" data-section="porque" aria-labelledby="zv-porque-title">
      <div className="zv-col zv-col--wide">
        <SectionHead
          id="zv-porque-title"
          label="Por qué se te van los clientes"
          title="Si no contestas, le escriben al de al lado."
          accent={[3, 4, 5, 6, 7, 8]}
          breakAfter={[2]}
          intro="Quien escribe por WhatsApp quiere respuesta ahora. Si no la recibe, se queda con el primero que contesta."
        />
        <ul className="zv-porque-grid" data-reveal>
          {LOSS_CAUSES.map((c) => (
            <li key={c.title} className="zv-porque-card" data-reveal-item>
              <span className="zv-porque-icon" aria-hidden="true">
                <Icon name={c.icon} size={22} />
              </span>
              <h3>{c.title}</h3>
              <p>{c.text}</p>
            </li>
          ))}
          <li className="zv-porque-card zv-porque-card--fix" data-reveal-item>
            <span className="zv-porque-icon" aria-hidden="true">
              <Icon name={LOSS_FIX.icon} size={22} />
            </span>
            <h3>{LOSS_FIX.title}</h3>
            <p>{LOSS_FIX.text}</p>
          </li>
        </ul>
      </div>
    </section>
  )
}

function Rubros() {
  return (
    <section id="rubros" className="zv-sec zv-rubros" data-section="rubros" aria-labelledby="zv-rubros-title">
      <div className="zv-sticky">
        <div className="zv-col">
          <SectionHead
            id="zv-rubros-title"
            label="Rubros"
            title="Sirve para tu negocio, sea cual sea."
            intro="Cada rubro parte con su plantilla: el agente ya sabe qué preguntar. Tú solo ajustas."
          />
          <ol className="zv-index" data-reveal>
            {/* El local de esta noche: queda activo hasta que la calle empieza a encenderse */}
            <li className="zv-index-row" data-reveal-item data-rubro={-1}>
              <span className="zv-index-n">00</span>
              <span className="zv-index-e" aria-hidden="true">
                <Icon name="unas" />
              </span>
              <span className="zv-index-l">Manicura y uñas</span>
              <span className="zv-index-d">Como Uñas Bella, la de esta noche: precio, hora y pedido de esmaltes.</span>
            </li>
            {STREET.map((s, i) => (
              <li key={s.id} className="zv-index-row" data-reveal-item data-rubro={i}>
                <span className="zv-index-n">{pad(i + 1)}</span>
                <span className="zv-index-e" aria-hidden="true">
                  <Icon name={s.id} />
                </span>
                <span className="zv-index-l">{s.label}</span>
                <span className="zv-index-d">{s.does}</span>
              </li>
            ))}
          </ol>
        </div>
        {/* Rótulos que siguen a cada letrero de la calle */}
        <div className="zv-tags" aria-hidden="true">
          {STREET.map((s, i) => (
            <div key={s.id} className="zv-tag" data-anchor={`rubro-${s.id}`} data-tag={i} data-keepout="left">
              <span className="zv-tag-l">
                <Icon name={s.id} size={15} /> {s.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function Negocios() {
  return (
    <section id="negocios" className="zv-sec zv-negocios" data-section="negocios" aria-labelledby="zv-negocios-title">
      <div className="zv-sticky">
        <div className="zv-col">
          <SectionHead id="zv-negocios-title" label="Varios negocios" title="Muchos negocios. Cero mezcla." accent={[2, 3]} />
          <div className="zv-cols" data-reveal>
            {MULTI.map((m, i) => (
              <article key={m.title} className="zv-card" data-reveal-item data-tilt>
                <div className="zv-tilt">
                  <p className="zv-card-n">{pad(i + 1)}</p>
                  <h3>{m.title}</h3>
                  <p>{m.text}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
        <div className="zv-roofs" aria-hidden="true">
          {STREET.map((s) => (
            <span key={s.id} className="zv-roof" data-anchor={`roof-${s.id}`} data-keepout="right">
              <i /> {s.label}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

function Limites() {
  return (
    <section id="limites" className="zv-sec zv-limites" data-section="limites" aria-labelledby="zv-limites-title">
      <div className="zv-col zv-col--wide">
        <SectionHead
          id="zv-limites-title"
          label="Con los pies en la tierra"
          title="Seguro: no inventa ni actúa por su cuenta."
          intro="Si no sabe algo, lo dice. Si el cliente reclama, te lo pasa."
        />
        <ol className="zv-list" data-reveal>
          {GUARDRAILS.map((g, i) => (
            <li key={g.title} data-reveal-item>
              <span className="zv-list-n">{pad(i + 1)}</span>
              <h3>{g.title}</h3>
              <p>{g.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

// Los dos casos usan el mismo orden (teléfono a la izquierda): la derecha queda
// libre para su escena 3D, el carro con Nico o la clínica con Camila.
function Caso({ caso }: { caso: (typeof CASES)[number] }) {
  const phone = <CasoPhone caso={caso} />
  const side = <CasoSteps caso={caso} />
  return (
    <section
      id={caso.id}
      className={`zv-sec zv-caso zv-${caso.id}`}
      data-section={caso.id}
      data-caso
      aria-labelledby={`${caso.id}-title`}
    >
      <div className="zv-col zv-col--wide">
        <SectionHead id={`${caso.id}-title`} n={caso.tag} label={caso.label} title={caso.title} accent={caso.accent} intro={caso.intro} big />
        <div className="zv-ft-grid" data-reveal>
          {phone}
          {side}
        </div>
      </div>
    </section>
  )
}

function Integraciones() {
  return (
    <section id="integraciones" className="zv-sec zv-integra" data-section="integraciones" aria-labelledby="zv-integra-title">
      <div className="zv-col zv-col--wide">
        <SectionHead
          id="zv-integra-title"
          label="Se conecta con lo que ya usas"
          title="Toda tu operación, dentro del chat."
          accent={[2]}
          intro="Agenda, cobra y reserva sin que tu cliente salga de la conversación."
        />
        <ul className="zv-integra-grid" data-reveal>
          {INTEGRATIONS.filter((it) => it.status === 'live').map((it) => (
            <li key={it.name} className="zv-integra-card" data-reveal-item data-tilt data-status={it.status}>
              <div className="zv-tilt">
                <span className="zv-integra-ico" aria-hidden="true">
                  <Icon name={it.name} size={20} />
                </span>
                <div className="zv-integra-body">
                  <p className="zv-integra-name">
                    {it.name}
                  </p>
                  <p className="zv-integra-text">{it.text}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Resuelve() {
  return (
    <section id="ahorro" className="zv-sec zv-ahorro" data-section="ahorro" aria-labelledby="zv-ahorro-title">
      <div className="zv-col zv-col--wide">
        <SectionHead
          id="zv-ahorro-title"
          label="Lo que resuelve"
          title="Menos horas contestando. Más tiempo para tu negocio."
          accent={[4]}
          intro="Cada pregunta que el agente contesta es tiempo que tu equipo recupera. Haz la cuenta con tus números."
          big
        />
        <div data-reveal>
          <Ahorro />
        </div>
      </div>
    </section>
  )
}

function Solicita() {
  const plans: SolicitarPlan[] = OFFERED_PLANS.filter((p): p is SolicitarPlan['id'] => p !== 'INICIAL').map((id) => ({
    id,
    label: PLAN_LABEL[id],
    monthly: PLAN_MONTHLY_CLP[id],
    setup: SETUP_FEE_BY_PLAN[id],
    agents: BUSINESS_LIMIT[id],
  }))
  const waBase = `https://wa.me/${COMPANY_SALES_WHATSAPP.replace(/\D/g, '')}`
  return (
    <section id="solicitar" className="zv-sec zv-solicitar" data-section="solicitar" aria-labelledby="zv-solicitar-title">
      <div className="zv-col zv-col--wide">
        <SectionHead
          id="zv-solicitar-title"
          label="Solicita tu agente"
          title="Seis respuestas y tu agente queda pedido."
          accent={[3]}
          intro="Responde lo que igual te íbamos a preguntar. Ves al tiro tu plan, el precio y lo que sigue, y la solicitud nos llega lista por WhatsApp."
        />
        <Solicitar plans={plans} waBase={waBase} />
      </div>
    </section>
  )
}

function Empieza() {
  return (
    <section id="empieza" className="zv-sec zv-empieza" data-section="empieza" aria-labelledby="zv-empieza-title">
      <div className="zv-col zv-col--wide">
        <SectionHead id="zv-empieza-title" label="Cómo empieza" title="Atendiendo en tu número, en cuatro pasos." />
        <ol className="zv-steps" data-reveal>
          {STEPS.map((s, i) => (
            <li key={s.title} className="zv-step" data-reveal-item data-tilt>
              <div className="zv-tilt">
                <span className="zv-step-n">{pad(i + 1)}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Final() {
  return (
    <section id="final" className="zv-sec zv-final" data-section="final" aria-labelledby="zv-final-title">
      <div className="zv-col" data-reveal>
        <p className="zv-label" data-reveal-item>
          Esta noche
        </p>
        <h2 id="zv-final-title" className="zv-h2 zv-h2--xl">
          <SplitWords text="Que ningún cliente más quede en visto." accent={[6]} />
        </h2>
        <p className="zv-intro" data-reveal-item>
          Pruébalo en tu WhatsApp. Si te convence, dejamos el tuyo funcionando en tu número.
        </p>
        <div className="zv-cta-row" data-reveal-item>
          <a href="#demo" className="zv-btn" data-magnetic data-cursor="Probar">
            Probar un bot ahora <span aria-hidden="true">↑</span>
          </a>
          <a href="#solicitar" className="zv-btn zv-btn--ghost" data-magnetic data-cursor="Contratar">
            Solicitar mi agente
          </a>
        </div>
        <div className="zv-contact" data-reveal-item>
          <p>¿Dudas sobre precios o si sirve para tu negocio?</p>
          {COMPANY_SALES_LIVE && (
            <a href={COMPANY_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" data-cursor="WhatsApp">
              <Icon name="whatsapp" size={16} /> Pregúntale a nuestro agente: WhatsApp {COMPANY_SALES_WHATSAPP}
            </a>
          )}
          <a href={COMPANY_PHONE_URL} data-cursor="Llamar">
            <Icon name="telefono" size={16} /> Llámanos al {COMPANY.phone}
          </a>
          <a href={`mailto:${COMPANY.email}`} data-cursor="Correo">
            <Icon name="correo" size={16} /> {COMPANY.email}
          </a>
        </div>
      </div>
    </section>
  )
}


/**
 * Cierre: después del recorrido por la ciudad, la página aterriza en una
 * pantalla quieta y ordenada — preguntas frecuentes y contacto, sobre fondo
 * sólido. El mundo 3D sigue detrás, pero acá ya no compite con el texto: quien
 * llegó hasta aquí está decidiendo, y necesita leer tranquilo.
 */
function Cierre() {
  return (
    <section id="preguntas" className="zv-cierre" aria-labelledby="zv-faq-title">
      <div className="zv-cierre-in">
        <div className="zv-faq">
          <div className="zv-faq-head">
            <p className="zv-label">Antes de decidir</p>
            <h2 id="zv-faq-title" className="zv-h2">
              Lo que todos nos preguntan
            </h2>
            <p className="zv-intro">
              Respuestas directas, sin letra chica. Si queda algo dando vueltas, escríbenos por WhatsApp y te
              contestamos nosotros.
            </p>
          </div>
          <ul className="zv-faq-list">
            {FAQ.map((f) => (
              <li key={f.q}>
                <details className="zv-faq-item">
                  <summary>
                    <span>{f.q}</span>
                    <span className="zv-faq-sign" aria-hidden="true" />
                  </summary>
                  <p>{f.a}</p>
                </details>
              </li>
            ))}
          </ul>
        </div>

        <aside className="zv-contacto" aria-labelledby="zv-contacto-title">
          <p className="zv-label">Hablemos</p>
          <h2 id="zv-contacto-title" className="zv-contacto-t">
            ¿Te queda una duda? Pregúntanos ahora.
          </h2>
          <p className="zv-contacto-p">
            Te atiende nuestro propio agente y, cuando hace falta, seguimos nosotros. Te respondemos el mismo día.
          </p>
          <div className="zv-contacto-list">
            {COMPANY_SALES_LIVE && (
              <a href={COMPANY_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" data-cursor="WhatsApp">
                <Icon name="whatsapp" size={18} />
                <span>
                  WhatsApp
                  <small>{COMPANY_SALES_WHATSAPP}</small>
                </span>
              </a>
            )}
            <a href={COMPANY_PHONE_URL} data-cursor="Llamar">
              <Icon name="telefono" size={18} />
              <span>
                Teléfono
                <small>{COMPANY.phone}</small>
              </span>
            </a>
            <a href={`mailto:${COMPANY.email}`} data-cursor="Correo">
              <Icon name="correo" size={18} />
              <span>
                Correo
                <small>{COMPANY.email}</small>
              </span>
            </a>
          </div>
          <a href="#demo" className="zv-btn zv-contacto-cta" data-magnetic data-cursor="Probar">
            Probar un bot ahora <span aria-hidden="true">↑</span>
          </a>
          <p className="zv-contacto-note">Empresa chilena · Emitimos factura · Soporte en Chile</p>
        </aside>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="zv-foot">
      <p className="zv-foot-word" aria-hidden="true">
        ZEROVISTO
      </p>
      <div className="zv-foot-cols">
        <div className="zv-foot-brand">
          <p className="zv-foot-name">{BRAND.name}</p>
          <p className="zv-foot-claim">{BRAND.tagline}</p>
          <p className="zv-foot-claim">Agentes de IA para negocios chilenos, en WhatsApp.</p>
          <p className="zv-foot-claim zv-foot-legal">{COMPANY.legalName}</p>
        </div>
        <nav aria-label="Secciones">
          <p className="zv-foot-h">Recorrido</p>
          <a href="#demo">Pruébalo</a>
          <a href="#rubros">Rubros</a>
          <a href="#integraciones">Integraciones</a>
          <a href="#precios">Precios</a>
          <a href="#preguntas">Preguntas</a>
          <Link href="/blog">Blog</Link>
        </nav>
        <nav aria-label="Contacto">
          <p className="zv-foot-h">Contacto</p>
          {COMPANY_SALES_LIVE && (
            <a href={COMPANY_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
              WhatsApp {COMPANY_SALES_WHATSAPP}
            </a>
          )}
          <a href={COMPANY_PHONE_URL}>{COMPANY.phone}</a>
          <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
        </nav>
        <nav aria-label="Legal y acceso">
          <p className="zv-foot-h">Legal y acceso</p>
          <Link href="/terminos">Términos</Link>
          <Link href="/privacidad">Privacidad</Link>
          <Link href="/panel">Ingresar al panel</Link>
        </nav>
      </div>
      <div className="zv-foot-row">
        <span className="zv-foot-c">
          &copy; {new Date().getFullYear()} {BRAND.name} · Hecho en Chile
        </span>
      </div>
    </footer>
  )
}

/** Datos estructurados para que Google entienda qué es ZeroVisto y lo muestre mejor. */
function HomeJsonLd() {
  const site = (process.env.NEXT_PUBLIC_URL || 'https://zerovistochile.com').replace(/\/$/, '')
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: BRAND.name,
        legalName: COMPANY.legalName,
        url: site,
        logo: `${site}/icon.svg`,
        email: COMPANY.email,
        telephone: COMPANY.phone,
        areaServed: 'CL',
        address: { '@type': 'PostalAddress', addressCountry: 'CL' },
      },
      {
        '@type': 'Service',
        name: 'Agente de IA para WhatsApp',
        serviceType: 'Atención y ventas automatizadas por WhatsApp con inteligencia artificial',
        provider: { '@type': 'Organization', name: BRAND.name, url: site },
        areaServed: { '@type': 'Country', name: 'Chile' },
        description:
          'Agente de IA que atiende WhatsApp: responde al instante, agenda horas, toma pedidos y cobra, y deriva a una persona cuando hace falta.',
      },
    ],
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
}

export default function Home() {
  return (
    <div className="zv">
      <HomeJsonLd />
      <a href="#contenido" className="zv-skip">
        Saltar al contenido
      </a>
      <Preloader />
      <World />
      {/* La palabra gigante vive en el mundo: detrás de los primeros planos y del texto */}
      <p className="zv-giant" aria-hidden="true">
        <span className="zv-giant-s" data-giant>
          <span className="zv-giant-in">ZEROVISTO</span>
        </span>
      </p>
      <Foreground />
      {/* Sombras de legibilidad pegadas a la pantalla: se funden con el scroll, sin bordes que entren deslizándose */}
      <div className="zv-shades" aria-hidden="true">
        <div className="zv-shade zv-shade--stage" data-shade="noche" />
        <div className="zv-shade zv-shade--left" data-shade="rubros" />
        <div className="zv-shade zv-shade--right" data-shade="negocios" />
      </div>
      <Nav />
      <Rail />
      <main id="contenido">
        <Hero />
        <Ticker />
        <Porque />
        <Demo />
        <div id="noche" data-section="noche">
          <Stage />
          <StaticStory />
        </div>
        <Rubros />
        {CASES.map((caso) => (
          <Caso key={caso.id} caso={caso} />
        ))}
        <Negocios />
        <Limites />
        <Integraciones />
        <Mesas />
        <Resuelve />
        <Precios />
        <Solicita />
        <Empieza />
        <Final />
        <Cierre />
      </main>
      <Footer />
      <Fab />
      <Pointer />
      <Motion />
    </div>
  )
}
