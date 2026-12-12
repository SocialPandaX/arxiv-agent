import type { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'

export async function GET(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const sp = request.nextUrl.searchParams
  const status = sp.get('status')?.trim() || ''
  const importance = sp.get('importance')?.trim() || ''
  const q = sp.get('q')?.trim() || ''
  const read = sp.get('read')
  const starred = sp.get('starred')
  const from = sp.get('from')?.trim() || ''
  const to = sp.get('to')?.trim() || ''
  const limit = Math.min(200, Math.max(1, parseInt(sp.get('limit') || '100', 10) || 100))
  const offset = Math.max(0, parseInt(sp.get('offset') || '0', 10) || 0)

  const andClauses: Prisma.PaperWhereInput[] = []
  if (status) andClauses.push({ status })
  if (importance && ['major', 'notable', 'normal'].includes(importance)) {
    andClauses.push({
      OR: [
        { importanceOverride: importance },
        { importanceOverride: null, aiImportance: importance },
      ],
    })
  }
  if (read === 'true') andClauses.push({ isRead: true })
  if (read === 'false') andClauses.push({ isRead: false })
  if (starred === 'true') andClauses.push({ isStarred: true })

  const publishedFilter: Prisma.DateTimeFilter = {}
  if (from) {
    const d = new Date(`${from}T00:00:00+08:00`)
    if (Number.isFinite(d.getTime())) publishedFilter.gte = d
  }
  if (to) {
    const d = new Date(`${to}T23:59:59+08:00`)
    if (Number.isFinite(d.getTime())) publishedFilter.lte = d
  }
  if (Object.keys(publishedFilter).length > 0) andClauses.push({ publishedAt: publishedFilter })

  if (q) {
    andClauses.push({
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { authors: { contains: q, mode: 'insensitive' } },
        { summaryZh: { contains: q, mode: 'insensitive' } },
        { arxivId: { contains: q, mode: 'insensitive' } },
      ],
    })
  }

  const where: Prisma.PaperWhereInput = andClauses.length > 0 ? { AND: andClauses } : {}
  const [papers, total] = await Promise.all([
    prisma.paper.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.paper.count({ where }),
  ])

  return NextResponse.json({ papers, total })
}
