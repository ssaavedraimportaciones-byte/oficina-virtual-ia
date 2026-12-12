import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BRAND } from '@/lib/brand'
import { ARTICLES, formatBlogDate, getArticle, type Block } from '@/lib/blog'
import { BlogCta, BlogHeader } from '../BlogChrome'

export function generateStaticParams() {
  return ARTICLES.map((a) => ({ slug: a.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const article = getArticle(slug)
  if (!article) return {}
  return {
    title: `${article.title} — ${BRAND.name}`,
    description: article.description,
    alternates: { canonical: `/blog/${article.slug}` },
    openGraph: {
      type: 'article',
      title: article.title,
      description: article.description,
      publishedTime: article.date,
      url: `/blog/${article.slug}`,
    },
  }
}

function renderBlock(block: Block, i: number) {
  switch (block.t) {
    case 'h2':
      return (
        <h2 key={i} className="mt-10 text-xl font-semibold text-white">
          {block.text}
        </h2>
      )
    case 'p':
      return (
        <p key={i} className="mt-4 text-[0.95rem] leading-relaxed text-gray-300">
          {block.text}
        </p>
      )
    case 'ul':
      return (
        <ul key={i} className="mt-4 flex list-disc flex-col gap-2 pl-5 text-[0.95rem] leading-relaxed text-gray-300">
          {block.items.map((it, j) => (
            <li key={j}>{it}</li>
          ))}
        </ul>
      )
    case 'quote':
      return (
        <blockquote key={i} className="mt-6 border-l-2 border-amber-500 pl-4 text-lg font-medium italic text-gray-200">
          {block.text}
        </blockquote>
      )
  }
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const article = getArticle(slug)
  if (!article) notFound()

  // Datos estructurados (Article) para que Google lo entienda y lo muestre mejor.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.description,
    datePublished: article.date,
    dateModified: article.date,
    author: { '@type': 'Organization', name: BRAND.name },
    publisher: { '@type': 'Organization', name: BRAND.name },
  }

  return (
    <div className="min-h-screen bg-[#04060e]">
      <BlogHeader />
      <main className="mx-auto max-w-3xl px-6 py-12">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        <Link href="/blog" className="text-sm text-gray-500 hover:text-amber-400">
          ← Volver al blog
        </Link>
        <article className="mt-6">
          <span className="text-xs font-medium uppercase tracking-wide text-amber-400">{article.tag}</span>
          <h1 className="mt-2 text-3xl font-bold leading-tight text-white">{article.title}</h1>
          <p className="mt-3 text-xs text-gray-600">
            {formatBlogDate(article.date)} · {article.readMinutes} min de lectura
          </p>
          <div className="mt-6">{article.body.map(renderBlock)}</div>
        </article>
        <BlogCta />
      </main>
    </div>
  )
}
