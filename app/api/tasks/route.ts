import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import { getAllJobHealth } from '@/lib/ops'
import type { TaskLog } from '@/types'

export async function GET(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const { searchParams } = request.nextUrl
  const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50))
  const offset = Math.max(0, parseInt(searchParams.get('offset') || '0', 10) || 0)

  const [tasks, total, health] = await Promise.all([
    prisma.taskLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    }) as Promise<TaskLog[]>,
    prisma.taskLog.count(),
    getAllJobHealth(),
  ])

  return NextResponse.json({ tasks, total, health })
}
