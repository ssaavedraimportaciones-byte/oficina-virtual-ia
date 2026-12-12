import type { MetadataRoute } from 'next'
import { ARTICLES } from '@/lib/blog'

function base(): string {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
  return (process.env.NEXT_PUBLIC_URL || (vercel ? `https://${vercel}` : 'https://zerovistochile.com')).replace(/\/$/, '')
}

/** Mapa del sitio para que Google encuentre e indexe todas las páginas públicas. */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = base()
  const now = new Date()
  return [
    { url: `${site}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: `${site}/blog`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    ...ARTICLES.map((a) => ({
      url: `${site}/blog/${a.slug}`,
      lastModified: new Date(a.date),
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),
    { url: `${site}/terminos`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${site}/privacidad`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
  ]
}
