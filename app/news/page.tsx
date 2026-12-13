import { requireAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import { ensureDefaultRssSources } from '@/lib/settings'
import NewsClient from './NewsClient'

export const dynamic = 'force-dynamic'

export default async function NewsPage() {
  await requireAuth()
  await ensureDefaultRssSources()

  const [sources, categoryRows, initialItems] = await Promise.all([
    prisma.rssSource.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, mode: true },
    }),
    prisma.newsItem.findMany({
      distinct: ['category'],
      select: { category: true },
      orderBy: { category: 'asc' },
    }),
    prisma.newsItem.findMany({
      include: {
        source: { select: { id: true, name: true } },
        entry: { select: { id: true, title: true, link: true, truncated: true } },
      },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    }),
  ])

  const serialized = initialItems.map((n) => ({
    id: n.id,
    title: n.title,
    category: n.category,
    summary: n.summary,
    url: n.url,
    publishedAt: n.publishedAt.toISOString(),
    aiImportance: n.aiImportance,
    importanceOverride: n.importanceOverride,
    importanceRule: n.importanceRule,
    importanceReason: n.importanceReason,
    overrideNote: n.overrideNote,
    suppressedReason: n.suppressedReason,
    isRead: n.isRead,
    isStarred: n.isStarred,
    alertedAt: n.alertedAt?.toISOString() || null,
    source: n.source,
    entry: n.entry,
  }))

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <header className="pb-5 border-b border-stone-200/90">
        <h1 className="font-editorial text-3xl font-bold tracking-tight text-stone-950">资讯库</h1>
        <p className="text-sm text-stone-500 mt-1">
          浏览从 RSS 拆解出的独立事件，或切换至按期号回看整期内容
        </p>
      </header>

      <NewsClient
        initialItems={serialized}
        sources={sources}
        categories={categoryRows.map((c) => c.category)}
      />
    </div>
  )
}
