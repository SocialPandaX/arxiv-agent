import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'

export async function GET(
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

  const [newsItems, papers] =
    digest.type === 'daily'
      ? await Promise.all([
          prisma.newsItem.findMany({
            where: { digestId: digest.id },
            include: { source: { select: { name: true } } },
            orderBy: { publishedAt: 'desc' },
          }),
          prisma.paper.findMany({
            where: { digestId: digest.id },
            orderBy: { publishedAt: 'desc' },
          }),
        ])
      : await Promise.all([
          prisma.newsItem.findMany({
            where: { publishedAt: { gte: digest.periodStart, lte: digest.periodEnd } },
            include: { source: { select: { name: true } } },
            orderBy: { publishedAt: 'desc' },
            take: 150,
          }),
          prisma.paper.findMany({
            where: { publishedAt: { gte: digest.periodStart, lte: digest.periodEnd } },
            orderBy: { publishedAt: 'desc' },
            take: 150,
          }),
        ])

  return NextResponse.json({ digest, newsItems, papers })
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireApiAuth()
  if (denied) return denied
  const { id } = await params

  try {
    await prisma.digest.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || '删除失败' }, { status: 500 })
  }
}
