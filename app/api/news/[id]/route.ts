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

  const data: Prisma.NewsItemUpdateInput = {}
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
    const updated = await prisma.newsItem.update({
      where: { id },
      data,
    })
    return NextResponse.json({ success: true, item: updated })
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
    await prisma.newsItem.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || '删除失败' }, { status: 500 })
  }
}
