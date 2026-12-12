import type { MetadataRoute } from 'next'

function base(): string {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
  return (process.env.NEXT_PUBLIC_URL || (vercel ? `https://${vercel}` : 'https://zerovistochile.com')).replace(/\/$/, '')
}

/**
 * Deja que Google recorra lo público (landing y blog) y mantiene fuera del
 * índice lo privado (panel, cuenta, administración, API, login/registro).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/panel', '/account', '/admin', '/api', '/login', '/registro', '/olvide-password', '/restablecer-password', '/verificar-email'],
      },
    ],
    sitemap: `${base()}/sitemap.xml`,
    host: base(),
  }
}
