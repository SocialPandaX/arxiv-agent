import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import { arxivCheckpointKey } from '@/lib/arxiv-plan'
import prisma from '@/lib/db'

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireApiAuth()
  if (denied) return denied
  const { id } = await params
  const body = await request.json()
  const { name, query, maxResults, emailTo, enabled } = body

  const task = await prisma.task.update({
    where: { id },
    data: {
      name,
      query,
      maxResults: parseInt(maxResults) || 50,
      emailTo: emailTo || null,
      enabled,
    },
  })

  return NextResponse.json(task)
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireApiAuth()
  if (denied) return denied
  const { id } = await params

  await prisma.$transaction([
    prisma.config.deleteMany({ where: { key: arxivCheckpointKey(id) } }),
    prisma.task.delete({ where: { id } }),
  ])
  return NextResponse.json({ success: true })
}
