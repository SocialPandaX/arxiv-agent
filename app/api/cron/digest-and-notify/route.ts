import { NextRequest, NextResponse } from 'next/server'
import { verifyCronAuth } from '@/lib/auth'
import { runDailyDigestAndNotify } from '@/lib/jobs/digest-and-notify'

export const maxDuration = 300

export async function GET(request: NextRequest) {
  const denied = verifyCronAuth(request)
  if (denied) return denied
  const forceWeekly = request.nextUrl.searchParams.get('weekly') === '1'
  const result = await runDailyDigestAndNotify({ forceWeekly })
  return NextResponse.json(result.body, { status: result.status })
}
