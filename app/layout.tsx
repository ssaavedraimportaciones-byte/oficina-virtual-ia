import type { Metadata } from 'next'
import { BRAND } from '@/lib/brand'
import './globals.css'

function siteUrl(): URL {
  try {
    const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
    return new URL(process.env.NEXT_PUBLIC_URL || (vercel ? `https://${vercel}` : 'http://localhost:3000'))
  } catch {
    return new URL('http://localhost:3000')
  }
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: {
    default: `${BRAND.name} — Agente de IA para WhatsApp e Instagram en Chile`,
    template: `%s`,
  },
  description:
    'Agente de IA para WhatsApp e Instagram en Chile: responde al instante, agenda horas, toma pedidos y cobra, y te pasa el caso cuando hace falta una persona. Empresa chilena, con factura. Para cualquier rubro.',
  keywords: [
    'agente de IA WhatsApp',
    'chatbot WhatsApp Chile',
    'agente IA para WhatsApp Chile',
    'inteligencia artificial WhatsApp negocio',
    'bot WhatsApp pymes Chile',
    'atención automática WhatsApp Instagram',
    'agendar y vender por WhatsApp',
    'WhatsApp Business API Chile',
  ],
  applicationName: BRAND.name,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'es_CL',
    siteName: BRAND.name,
    url: '/',
    title: `${BRAND.name} — Agente de IA para WhatsApp e Instagram en Chile`,
    description:
      'Responde al instante en WhatsApp e Instagram, agenda, toma pedidos y cobra. Ningún cliente queda en visto. Empresa chilena, con factura.',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${BRAND.name} — Agente de IA para WhatsApp e Instagram en Chile`,
    description: 'Responde al instante en WhatsApp e Instagram, agenda, toma pedidos y cobra. Ningún cliente queda en visto.',
  },
  robots: { index: true, follow: true },
  // Verificación del dominio zerovistochile.com en Meta Business (Configuración del negocio → Dominios).
  other: {
    'facebook-domain-verification': 'lkyhapp8ek24xh2qsluntbfx9r6zqr',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CL" className="dark" suppressHydrationWarning>
      <head>
        {/* Antes de pintar: si se permite el movimiento, la landing arma su escenario animado; si no, queda la versión estática. */}
        <script
          dangerouslySetInnerHTML={{
            __html: "try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('js-motion')}catch(e){}",
          }}
        />
      </head>
      <body className="bg-gray-950 text-gray-50 antialiased">{children}</body>
    </html>
  )
}
