import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'

export async function PATCH(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const body = (await request.json().catch(() => ({}))) as {
    arxivIds?: string[]
    isRead?: boolean
  }
  if (!body.arxivIds?.length || typeof body.isRead !== 'boolean') {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const res = await prisma.paper.updateMany({
    where: { arxivId: { in: body.arxivIds } },
    data: { isRead: body.isRead },
  })
  return NextResponse.json({ success: true, count: res.count })
}

export async function DELETE(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied
  const body = (await request.json()) as { arxivIds: string[] }

  if (!body.arxivIds?.length) {
    return NextResponse.json({ error: 'No papers selected' }, { status: 400 })
  }

  try {
    await prisma.paper.deleteMany({
      where: { arxivId: { in: body.arxivIds } },
    })
    return NextResponse.json({ success: true, count: body.arxivIds.length })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || 'Failed to delete papers' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied
  const body = (await request.json()) as { arxivIds: string[] }

  if (!body.arxivIds?.length) {
    return NextResponse.json({ error: 'No papers selected' }, { status: 400 })
  }

  try {
    const origin = request.nextUrl.origin || process.env.NEXT_PUBLIC_URL || 'http://localhost:3000'
    const cookie = request.headers.get('cookie') || ''
    const results = await Promise.all(
      body.arxivIds.map((id) =>
        fetch(`${origin}/api/papers/${encodeURIComponent(id)}/analyze`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(cookie ? { cookie } : {}),
          },
        }).then((r) => r.json())
      )
    )
    return NextResponse.json({ success: true, count: body.arxivIds.length, results })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || 'Failed to analyze papers' }, { status: 500 })
  }
}
