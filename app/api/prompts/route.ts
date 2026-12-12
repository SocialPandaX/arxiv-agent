import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import { DEFAULT_PROMPTS } from '@/lib/defaults'
import { ensureDefaultPrompts } from '@/lib/settings'

export async function GET() {
  const denied = await requireApiAuth()
  if (denied) return denied

  // 对升级后的旧数据库增量补齐缺失的新增默认提示词，不覆盖用户已修改的旧记录。
  await ensureDefaultPrompts()
  const rows = await prisma.prompt.findMany()
  const order = new Map(DEFAULT_PROMPTS.map((p, idx) => [p.name, idx]))
  const prompts = rows.sort((a, b) => (order.get(a.name) ?? 999) - (order.get(b.name) ?? 999))

  return NextResponse.json({ prompts })
}

export async function PUT(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const body = (await request.json().catch(() => ({}))) as {
    prompts?: Array<{ name: string; content: string }>
  }
  const prompts = body.prompts
  if (!prompts?.length) {
    return NextResponse.json({ error: 'No prompts provided' }, { status: 400 })
  }

  try {
    const results = await Promise.all(
      prompts.map((p) =>
        prisma.prompt.upsert({
          where: { name: p.name },
          update: { content: p.content },
          create: { name: p.name, content: p.content },
        })
      )
    )
    return NextResponse.json({ success: true, count: results.length })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || 'Failed to update prompts' }, { status: 500 })
  }
}
