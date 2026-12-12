import type { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireApiAuth()
  if (denied) return denied
  const { id } = await params

  const body = (await request.json().catch(() => ({}))) as {
    isRead?: boolean
    isStarred?: boolean
    importanceOverride?: string | null
    overrideNote?: string | null
  }

  const data: Prisma.PaperUpdateInput = {}
  if (typeof body.isRead === 'boolean') data.isRead = body.isRead
  if (typeof body.isStarred === 'boolean') data.isStarred = body.isStarred

  if (body.importanceOverride !== undefined) {
    if (body.importanceOverride === null || body.importanceOverride === '') {
      data.importanceOverride = null
      data.overrideNote = null
      data.overrideAt = null
    } else if (['major', 'notable', 'normal'].includes(body.importanceOverride)) {
      data.importanceOverride = body.importanceOverride
      data.overrideAt = new Date()
      if (body.overrideNote !== undefined) {
        data.overrideNote = body.overrideNote ? String(body.overrideNote).trim().slice(0, 300) : null
      }
    } else {
      return NextResponse.json({ error: '无效的重要度取值' }, { status: 400 })
    }
  } else if (body.overrideNote !== undefined) {
    data.overrideNote = body.overrideNote ? String(body.overrideNote).trim().slice(0, 300) : null
  }

  try {
    const existing = await prisma.paper.findFirst({
      where: { OR: [{ arxivId: id }, { id }] },
      select: { id: true },
    })
    if (!existing) {
      return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
    }
    const updated = await prisma.paper.update({
      where: { id: existing.id },
      data,
    })
    return NextResponse.json({ success: true, paper: updated })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || '更新失败' }, { status: 500 })
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireApiAuth()
  if (denied) return denied
  const { id } = await params

  try {
    await prisma.paper.delete({ where: { arxivId: id } })
    return NextResponse.json({ success: true })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || 'Failed to delete paper' }, { status: 500 })
  }
}
