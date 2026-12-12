import { NextRequest, NextResponse } from 'next/server'
import { verifyCronAuth } from '@/lib/auth'
import { runRssCheck } from '@/lib/jobs/rss-check'

export const maxDuration = 300

export async function GET(request: NextRequest) {
  const denied = verifyCronAuth(request)
  if (denied) return denied
  const result = await runRssCheck()
  return NextResponse.json(result.body, { status: result.status })
}
