import QRCode from 'qrcode'
import Icon from './Icon'
import { DEMO_BOTS, waLink } from './resultados'

/**
 * La prueba que no se puede fingir: el visitante le escribe al agente desde su
 * propio WhatsApp. En el celular abre el chat; en el computador, el QR lo lleva
 * al celular, que es donde de verdad va a usarlo su cliente.
 */
export default async function Demo() {
  const bots = await Promise.all(
    DEMO_BOTS.map(async (bot) => ({
      bot,
      href: waLink(bot),
      qr: await QRCode.toString(waLink(bot), {
        type: 'svg',
        margin: 0,
        errorCorrectionLevel: 'M',
        color: { dark: '#efe7d8', light: '#00000000' },
      }),
    })),
  )

  return (
    <section id="demo" className="zv-sec zv-envivo" data-section="demo" aria-labelledby="zv-demo-title">
      <div className="zv-col zv-col--wide">
        <header className="zv-head">
          <p className="zv-label">
            En vivo, ahora mismo
          </p>
          <h2 id="zv-demo-title" className="zv-h2">
            No nos creas. <em>Escríbele.</em>
          </h2>
          <p className="zv-intro">
            Tres negocios de demostración, conectados de verdad con el mismo agente que tendrás tú.
            Escríbeles desde tu WhatsApp, a la hora que sea.
          </p>
        </header>

        <ul className="zv-demo-grid" data-reveal>
          {bots.map(({ bot, href, qr }) => (
            <li key={bot.id} className="zv-demo-card" data-reveal-item data-bot={bot.id}>
              <div className="zv-demo-top">
                <span className="zv-demo-emoji" aria-hidden="true">
                  <Icon name={bot.id} size={20} />
                </span>
                <div>
                  <h3 className="zv-demo-name">{bot.name}</h3>
                  <p className="zv-demo-rubro">{bot.rubro}</p>
                </div>
                <span className="zv-demo-live">
                  <i aria-hidden="true" /> En línea
                </span>
              </div>

              <p className="zv-demo-try-k">Pruébale esto:</p>
              <ul className="zv-demo-try">
                {bot.tryIt.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>

              <div className="zv-demo-bottom">
                <div
                  className="zv-demo-qr"
                  role="img"
                  aria-label={`Código QR para escribirle a ${bot.name} por WhatsApp`}
                  dangerouslySetInnerHTML={{ __html: qr }}
                />
                <div className="zv-demo-actions">
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="zv-btn zv-btn--sm"
                    data-magnetic
                    data-cursor="WhatsApp"
                  >
                    Escribirle <span aria-hidden="true">↗</span>
                  </a>
                  <p className="zv-demo-phone">{bot.phone}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <p className="zv-demo-measure" data-reveal>
          ¿Estás en el computador? Escanea el código con tu celular.
        </p>

      </div>
    </section>
  )
}
