import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import { runArxivCheck } from '@/lib/jobs/arxiv-check'
import { runDailyDigestAndNotify } from '@/lib/jobs/digest-and-notify'
import { runRssCheck } from '@/lib/jobs/rss-check'

export const maxDuration = 300

export async function POST(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const body = (await request.json().catch(() => ({}))) as { job?: string }
  switch (body.job) {
    case 'arxiv': {
      const res = await runArxivCheck()
      return NextResponse.json(res.body, { status: res.status })
    }
    case 'rss': {
      const res = await runRssCheck()
      return NextResponse.json(res.body, { status: res.status })
    }
    case 'digest': {
      const res = await runDailyDigestAndNotify({ skipWeekly: true })
      return NextResponse.json(res.body, { status: res.status })
    }
    case 'weekly': {
      const res = await runDailyDigestAndNotify({ forceWeekly: true })
      return NextResponse.json(res.body, { status: res.status })
    }
    default:
      return NextResponse.json(
        { error: '无效的任务类型，支持 arxiv / rss / digest / weekly' },
        { status: 400 }
      )
  }
}
