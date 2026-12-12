import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import { generatePeriodDigest } from '@/lib/jobs/digest-and-notify'

export const maxDuration = 120

export async function GET(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const { searchParams } = request.nextUrl
  const type = searchParams.get('type')
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '40', 10) || 40))

  const where = type && ['daily', 'weekly', 'custom'].includes(type) ? { type } : {}
  const digests = await prisma.digest.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      type: true,
      title: true,
      periodStart: true,
      periodEnd: true,
      overview: true,
      contentJson: true,
      emailSent: true,
      emailSentAt: true,
      hadImage: true,
      createdAt: true,
    },
  })

  return NextResponse.json({ digests })
}

export async function POST(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const body = (await request.json().catch(() => ({}))) as {
    days?: number
    startDate?: string
    endDate?: string
  }

  let periodStart: Date
  let periodEnd = new Date()

  if (body.startDate) {
    const parsedStart = new Date(`${body.startDate}T00:00:00+08:00`)
    if (!Number.isFinite(parsedStart.getTime())) {
      return NextResponse.json({ error: '开始日期格式无效' }, { status: 400 })
    }
    periodStart = parsedStart
    if (body.endDate) {
      const parsedEnd = new Date(`${body.endDate}T23:59:59+08:00`)
      if (!Number.isFinite(parsedEnd.getTime())) {
        return NextResponse.json({ error: '结束日期格式无效' }, { status: 400 })
      }
      periodEnd = parsedEnd
    }
    if (periodEnd.getTime() < periodStart.getTime()) {
      return NextResponse.json({ error: '结束日期不能早于开始日期' }, { status: 400 })
    }
    if (periodEnd.getTime() - periodStart.getTime() > 90 * 24 * 60 * 60 * 1000) {
      return NextResponse.json({ error: '单次汇总范围最多支持 90 天' }, { status: 400 })
    }
  } else {
    const days = Math.min(30, Math.max(1, Number(body.days) || 3))
    periodStart = new Date(periodEnd.getTime() - days * 24 * 60 * 60 * 1000)
  }

  try {
    const result = await generatePeriodDigest({
      type: 'custom',
      periodStart,
      periodEnd,
      sendEmail: false,
      deadlineAt: Date.now() + 105_000,
    })
    return NextResponse.json({ success: true, digest: result.digest })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || '生成补课简报失败' }, { status: 500 })
  }
}
