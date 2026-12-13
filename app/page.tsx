import { requireAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import { getAllJobHealth } from '@/lib/ops'
import type { DigestSnapshot } from '@/types'
import DigestHomeClient, {
  type SerializedDigestDetail,
  type SerializedDigestSummary,
  type SerializedLinkedItem,
} from './components/DigestHomeClient'

export const dynamic = 'force-dynamic'

function parseSnapshot(raw: unknown): DigestSnapshot {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<DigestSnapshot>
  return {
    counts: {
      newsTotal: obj.counts?.newsTotal ?? 0,
      newsMajor: obj.counts?.newsMajor ?? 0,
      newsNotable: obj.counts?.newsNotable ?? 0,
      papersTotal: obj.counts?.papersTotal ?? 0,
      papersMajor: obj.counts?.papersMajor ?? 0,
      papersNotable: obj.counts?.papersNotable ?? 0,
      suppressedMajorNews: obj.counts?.suppressedMajorNews ?? 0,
      emailMajorShown: obj.counts?.emailMajorShown ?? 0,
      emailMajorOverflow: obj.counts?.emailMajorOverflow ?? 0,
    },
    majorItems: Array.isArray(obj.majorItems) ? obj.majorItems : [],
    notableItems: Array.isArray(obj.notableItems) ? obj.notableItems : [],
    normalItems: Array.isArray(obj.normalItems) ? obj.normalItems : [],
    fallbackNormalUsed: Boolean(obj.fallbackNormalUsed),
    healthSummary: typeof obj.healthSummary === 'string' ? obj.healthSummary : undefined,
    models: obj.models,
  }
}

export default async function BriefingHomePage({
  searchParams,
}: {
  searchParams: Promise<{ digest?: string }>
}) {
  await requireAuth()
  const { digest: requestedId } = await searchParams

  const [digests, unreadNews, unreadPapers, unreadMajorNews, unreadMajorPapers, health] =
    await Promise.all([
      prisma.digest.findMany({
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      prisma.newsItem.count({ where: { isRead: false } }),
      prisma.paper.count({ where: { isRead: false } }),
      prisma.newsItem.count({
        where: {
          isRead: false,
          OR: [{ importanceOverride: 'major' }, { importanceOverride: null, aiImportance: 'major' }],
        },
      }),
      prisma.paper.count({
        where: {
          isRead: false,
          OR: [{ importanceOverride: 'major' }, { importanceOverride: null, aiImportance: 'major' }],
        },
      }),
      getAllJobHealth(),
    ])

  const summaries: SerializedDigestSummary[] = digests.map((d) => ({
    id: d.id,
    type: d.type,
    title: d.title,
    periodStart: d.periodStart.toISOString(),
    periodEnd: d.periodEnd.toISOString(),
    emailSent: d.emailSent,
    hadImage: d.hadImage,
    createdAt: d.createdAt.toISOString(),
    counts: parseSnapshot(d.contentJson).counts,
  }))

  const activeRow =
    (requestedId ? digests.find((d) => d.id === requestedId) : undefined) || digests[0] || null

  let initialDetail: SerializedDigestDetail | null = null
  if (activeRow) {
    const [newsRows, paperRows] =
      activeRow.type === 'daily'
        ? await Promise.all([
            prisma.newsItem.findMany({
              where: { digestId: activeRow.id },
              include: { source: { select: { name: true } } },
              orderBy: { publishedAt: 'desc' },
            }),
            prisma.paper.findMany({
              where: { digestId: activeRow.id },
              orderBy: { publishedAt: 'desc' },
            }),
          ])
        : await Promise.all([
            prisma.newsItem.findMany({
              where: { publishedAt: { gte: activeRow.periodStart, lte: activeRow.periodEnd } },
              include: { source: { select: { name: true } } },
              orderBy: { publishedAt: 'desc' },
              take: 150,
            }),
            prisma.paper.findMany({
              where: { publishedAt: { gte: activeRow.periodStart, lte: activeRow.periodEnd } },
              orderBy: { publishedAt: 'desc' },
              take: 150,
            }),
          ])

    const linkedItems: SerializedLinkedItem[] = [
      ...newsRows.map((n) => ({
        kind: 'news' as const,
        id: n.id,
        title: n.title,
        summary: n.summary,
        sourceLabel: n.source.name,
        category: n.category,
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
      })),
      ...paperRows.map((p) => ({
        kind: 'paper' as const,
        id: p.id,
        arxivId: p.arxivId,
        title: p.title,
        summary: p.summaryZh || p.summary.slice(0, 260),
        sourceLabel: `${p.authors.split(',').slice(0, 3).join(', ')}${p.categories ? ` (${p.categories.split(',')[0].trim()})` : ''}`,
        url: `https://arxiv.org/abs/${p.arxivId}`,
        publishedAt: p.publishedAt.toISOString(),
        aiImportance: p.aiImportance,
        importanceOverride: p.importanceOverride,
        importanceRule: p.importanceRule,
        importanceReason: p.importanceReason,
        overrideNote: p.overrideNote,
        suppressedReason: null,
        isRead: p.isRead,
        isStarred: p.isStarred,
      })),
    ]

    initialDetail = {
      id: activeRow.id,
      type: activeRow.type,
      title: activeRow.title,
      periodStart: activeRow.periodStart.toISOString(),
      periodEnd: activeRow.periodEnd.toISOString(),
      overview: activeRow.overview,
      emailSent: activeRow.emailSent,
      emailSentAt: activeRow.emailSentAt?.toISOString() || null,
      hadImage: activeRow.hadImage,
      createdAt: activeRow.createdAt.toISOString(),
      snapshot: parseSnapshot(activeRow.contentJson),
      linkedItems,
    }
  }

  const failingJobs = health.filter((h) => h.consecutiveFailures > 0).length

  return (
    <DigestHomeClient
      initialSummaries={summaries}
      initialDetail={initialDetail}
      stats={{
        unreadTotal: unreadNews + unreadPapers,
        unreadMajor: unreadMajorNews + unreadMajorPapers,
        failingJobs,
      }}
    />
  )
}
