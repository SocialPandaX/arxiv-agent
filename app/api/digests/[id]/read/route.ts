import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireApiAuth()
  if (denied) return denied
  const { id } = await params

  const digest = await prisma.digest.findUnique({ where: { id } })
  if (!digest) {
    return NextResponse.json({ error: 'Digest not found' }, { status: 404 })
  }

  const newsWhere =
    digest.type === 'daily'
      ? { digestId: digest.id, isRead: false }
      : { publishedAt: { gte: digest.periodStart, lte: digest.periodEnd }, isRead: false }
  const paperWhere =
    digest.type === 'daily'
      ? { digestId: digest.id, isRead: false }
      : { publishedAt: { gte: digest.periodStart, lte: digest.periodEnd }, isRead: false }

  const [newsRes, paperRes] = await prisma.$transaction([
    prisma.newsItem.updateMany({ where: newsWhere, data: { isRead: true } }),
    prisma.paper.updateMany({ where: paperWhere, data: { isRead: true } }),
  ])

  return NextResponse.json({
    success: true,
    markedNews: newsRes.count,
    markedPapers: paperRes.count,
  })
}
