import Link from 'next/link'
import { BrandLockup } from '@/app/BrandMark'
import { COMPANY_SALES_LIVE, COMPANY_SALES_WHATSAPP, COMPANY_WHATSAPP_URL } from '@/lib/legal'

/** Marco común del blog: cabecera con la marca y un cierre con llamado a la acción. */
export function BlogHeader() {
  return (
    <header className="mx-auto flex max-w-3xl items-center justify-between px-6 pt-10">
      <Link href="/" className="inline-flex" aria-label="Volver al inicio">
        <BrandLockup size={22} className="text-base" />
      </Link>
      <Link href="/blog" className="text-sm text-gray-400 hover:text-amber-400">
        Blog
      </Link>
    </header>
  )
}

export function BlogCta() {
  return (
    <aside className="mt-14 rounded-2xl border border-amber-500/30 bg-amber-500/[0.05] p-6 sm:p-8">
      <p className="text-lg font-semibold text-white">¿Quieres verlo con tu propio negocio?</p>
      <p className="mt-2 text-sm leading-relaxed text-gray-300">
        Prueba el agente en tu WhatsApp y, si te convence, lo dejamos funcionando en tu número. Somos una empresa
        chilena, emitimos factura y te acompañamos en la puesta en marcha.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link
          href="/#demo"
          className="rounded-full bg-amber-500 px-5 py-2.5 text-sm font-medium text-gray-950 transition-colors hover:bg-amber-400"
        >
          Probar un bot ahora
        </Link>
        {COMPANY_SALES_LIVE && (
          <a
            href={COMPANY_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-gray-700 px-5 py-2.5 text-sm text-gray-200 transition-colors hover:border-amber-500 hover:text-amber-400"
          >
            Escríbenos: {COMPANY_SALES_WHATSAPP}
          </a>
        )}
      </div>
    </aside>
  )
}
