import type { Prisma } from '@prisma/client'
import { requireAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import PapersClient from './PapersClient'

export const dynamic = 'force-dynamic'

export default async function PapersPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string
    importance?: string
    q?: string
    read?: string
    starred?: string
    from?: string
    to?: string
  }>
}) {
  await requireAuth()
  const sp = await searchParams

  const andClauses: Prisma.PaperWhereInput[] = []
  if (sp.status) andClauses.push({ status: sp.status })
  if (sp.importance && ['major', 'notable', 'normal'].includes(sp.importance)) {
    andClauses.push({
      OR: [
        { importanceOverride: sp.importance },
        { importanceOverride: null, aiImportance: sp.importance },
      ],
    })
  }
  if (sp.read === 'false') andClauses.push({ isRead: false })
  if (sp.starred === 'true') andClauses.push({ isStarred: true })
  if (sp.q?.trim()) {
    const q = sp.q.trim()
    andClauses.push({
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { authors: { contains: q, mode: 'insensitive' } },
        { summaryZh: { contains: q, mode: 'insensitive' } },
        { arxivId: { contains: q, mode: 'insensitive' } },
      ],
    })
  }
  const pubFilter: Prisma.DateTimeFilter = {}
  if (sp.from) {
    const d = new Date(`${sp.from}T00:00:00+08:00`)
    if (Number.isFinite(d.getTime())) pubFilter.gte = d
  }
  if (sp.to) {
    const d = new Date(`${sp.to}T23:59:59+08:00`)
    if (Number.isFinite(d.getTime())) pubFilter.lte = d
  }
  if (Object.keys(pubFilter).length > 0) andClauses.push({ publishedAt: pubFilter })

  const where: Prisma.PaperWhereInput = andClauses.length > 0 ? { AND: andClauses } : {}
  const papers = await prisma.paper.findMany({
    where,
    orderBy: { publishedAt: 'desc' },
    take: 100,
  })

  const serialized = papers.map((p) => ({
    id: p.id,
    arxivId: p.arxivId,
    title: p.title,
    authors: p.authors,
    categories: p.categories,
    summaryZh: p.summaryZh,
    publishedAt: p.publishedAt.toISOString(),
    status: p.status,
    aiImportance: p.aiImportance,
    importanceOverride: p.importanceOverride,
    importanceRule: p.importanceRule,
    importanceReason: p.importanceReason,
    overrideNote: p.overrideNote,
    isRead: p.isRead,
    isStarred: p.isStarred,
  }))

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <header className="pb-5 border-b border-stone-200/90">
        <h1 className="font-editorial text-3xl font-bold tracking-tight text-stone-950">论文库</h1>
        <p className="text-sm text-stone-500 mt-1">
          按重要度、状态与关键词检索 arXiv 论文，点击标题进入全文 PDF 深入分析
        </p>
      </header>

      <PapersClient key={JSON.stringify(sp)} initialPapers={serialized} filters={sp} />
    </div>
  )
}
