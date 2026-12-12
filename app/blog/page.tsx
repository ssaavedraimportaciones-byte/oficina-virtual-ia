import type { Metadata } from 'next'
import Link from 'next/link'
import { BRAND } from '@/lib/brand'
import { ARTICLES_SORTED, formatBlogDate } from '@/lib/blog'
import { BlogHeader } from './BlogChrome'

export const metadata: Metadata = {
  title: `Blog — ${BRAND.name}`,
  description:
    'Guías claras sobre atención por WhatsApp, agentes de IA y cómo dejar de perder clientes, pensadas para negocios en Chile.',
  alternates: { canonical: '/blog' },
}

export default function BlogIndex() {
  return (
    <div className="min-h-screen bg-[#04060e]">
      <BlogHeader />
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-bold text-white">Blog</h1>
        <p className="mt-2 text-gray-400">
          Ideas claras para atender mejor por WhatsApp y no perder clientes, pensadas para negocios en Chile.
        </p>

        <ul className="mt-10 flex flex-col divide-y divide-gray-800 border-t border-gray-800">
          {ARTICLES_SORTED.map((a) => (
            <li key={a.slug}>
              <Link href={`/blog/${a.slug}`} className="group block py-6">
                <span className="text-xs font-medium uppercase tracking-wide text-amber-400">{a.tag}</span>
                <h2 className="mt-1 text-xl font-semibold text-white group-hover:text-amber-300">{a.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-gray-400">{a.description}</p>
                <p className="mt-2 text-xs text-gray-600">
                  {formatBlogDate(a.date)} · {a.readMinutes} min de lectura
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  )
}
