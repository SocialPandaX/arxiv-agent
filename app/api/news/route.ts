import type { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'

function importanceWhere(level: string | null): Prisma.NewsItemWhereInput {
  if (!level || !['major', 'notable', 'normal'].includes(level)) return {}
  return {
    OR: [
      { importanceOverride: level },
      { importanceOverride: null, aiImportance: level },
    ],
  }
}

export async function GET(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const sp = request.nextUrl.searchParams
  const mode = sp.get('mode') === 'entries' ? 'entries' : 'items'
  const sourceId = sp.get('sourceId')?.trim() || ''
  const category = sp.get('category')?.trim() || ''
  const importance = sp.get('importance')?.trim() || ''
  const q = sp.get('q')?.trim() || ''
  const read = sp.get('read')
  const starred = sp.get('starred')
  const from = sp.get('from')?.trim() || ''
  const to = sp.get('to')?.trim() || ''
  const limit = Math.min(200, Math.max(1, parseInt(sp.get('limit') || '100', 10) || 100))
  const offset = Math.max(0, parseInt(sp.get('offset') || '0', 10) || 0)

  const publishedFilter: Prisma.DateTimeFilter = {}
  if (from) {
    const d = new Date(`${from}T00:00:00+08:00`)
    if (Number.isFinite(d.getTime())) publishedFilter.gte = d
  }
  if (to) {
    const d = new Date(`${to}T23:59:59+08:00`)
    if (Number.isFinite(d.getTime())) publishedFilter.lte = d
  }

  if (mode === 'entries') {
    const where: Prisma.RssEntryWhereInput = {
      ...(sourceId ? { sourceId } : {}),
      ...(Object.keys(publishedFilter).length > 0 ? { publishedAt: publishedFilter } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { items: { some: { title: { contains: q, mode: 'insensitive' } } } },
              { items: { some: { summary: { contains: q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    }

    const [entries, total] = await Promise.all([
      prisma.rssEntry.findMany({
        where,
        include: {
          source: { select: { id: true, name: true, mode: true } },
          items: { orderBy: { createdAt: 'asc' } },
        },
        orderBy: { publishedAt: 'desc' },
        take: Math.min(limit, 50),
        skip: offset,
      }),
      prisma.rssEntry.count({ where }),
    ])
    return NextResponse.json({ entries, total })
  }

  const andClauses: Prisma.NewsItemWhereInput[] = []
  const impClause = importanceWhere(importance)
  if (Object.keys(impClause).length > 0) andClauses.push(impClause)
  if (sourceId) andClauses.push({ sourceId })
  if (category) andClauses.push({ category })
  if (read === 'true') andClauses.push({ isRead: true })
  if (read === 'false') andClauses.push({ isRead: false })
  if (starred === 'true') andClauses.push({ isStarred: true })
  if (Object.keys(publishedFilter).length > 0) andClauses.push({ publishedAt: publishedFilter })
  if (q) {
    andClauses.push({
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { summary: { contains: q, mode: 'insensitive' } },
        { importanceReason: { contains: q, mode: 'insensitive' } },
      ],
    })
  }

  const where: Prisma.NewsItemWhereInput = andClauses.length > 0 ? { AND: andClauses } : {}
  const [items, total] = await Promise.all([
    prisma.newsItem.findMany({
      where,
      include: {
        source: { select: { id: true, name: true } },
        entry: { select: { id: true, title: true, link: true, truncated: true } },
      },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take: limit,
      skip: offset,
    }),
    prisma.newsItem.count({ where }),
  ])

  return NextResponse.json({ items, total })
}
