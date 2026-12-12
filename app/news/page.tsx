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
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">资讯库</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          浏览从 RSS 拆解出的独立事件，或切换至「按期号回看」整期阅读
        </p>
      </div>

      <NewsClient
        initialItems={serialized}
        sources={sources}
        categories={categoryRows.map((c) => c.category)}
      />
    </div>
  )
}
