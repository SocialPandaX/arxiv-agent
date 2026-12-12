import { NextRequest, NextResponse } from 'next/server'
import { verifyCronAuth } from '@/lib/auth'
import { runArxivCheck } from '@/lib/jobs/arxiv-check'

export const maxDuration = 300

/** 向后兼容旧定时入口，直接委托给 arxiv-check。 */
export async function GET(request: NextRequest) {
  const denied = verifyCronAuth(request)
  if (denied) return denied
  const result = await runArxivCheck()
  return NextResponse.json(result.body, { status: result.status })
}
