import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import { safeHttpUrl } from '@/lib/grading'
import { isModelProvider } from '@/lib/providers/models'
import { encryptNewSecret, isMaskedValue, maskSecret, safeDecrypt } from '@/lib/settings'

function parseOptionalPositiveInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null
  const n = Number(val)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

function parseOptionalTemp(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null
  const n = Number(val)
  return Number.isFinite(n) && n >= 0 && n <= 2 ? n : null
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireApiAuth()
  if (denied) return denied
  const { id } = await params

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const url = safeHttpUrl(body.url)
  if (!name || !url) {
    return NextResponse.json({ error: '名称和合法的 HTTP/HTTPS RSS 地址为必填项' }, { status: 400 })
  }

  const textProvider =
    typeof body.textProvider === 'string' && body.textProvider.trim()
      ? isModelProvider(body.textProvider.trim())
        ? body.textProvider.trim()
        : null
      : null
  if (typeof body.textProvider === 'string' && body.textProvider.trim() && !textProvider) {
    return NextResponse.json({ error: '不支持的模型供应商' }, { status: 400 })
  }

  const data: Prisma.RssSourceUpdateInput = {
    name,
    url,
    mode: body.mode === 'article' ? 'article' : 'digest',
    maxItems: Math.min(30, Math.max(1, Number(body.maxItems) || 5)),
    filterRecentOnly: body.filterRecentOnly !== false,
    enabled: body.enabled !== false,
    textProvider,
    textModel: typeof body.textModel === 'string' && body.textModel.trim() ? body.textModel.trim() : null,
    textBaseUrl: typeof body.textBaseUrl === 'string' && body.textBaseUrl.trim() ? body.textBaseUrl.trim() : null,
    aiContextWindow: parseOptionalPositiveInt(body.aiContextWindow),
    aiMaxTokens: parseOptionalPositiveInt(body.aiMaxTokens),
    aiTemperature: parseOptionalTemp(body.aiTemperature),
    systemPrompt: typeof body.systemPrompt === 'string' && body.systemPrompt.trim() ? body.systemPrompt.trim() : null,
    userPromptTemplate:
      typeof body.userPromptTemplate === 'string' && body.userPromptTemplate.trim()
        ? body.userPromptTemplate.trim()
        : null,
  }

  if (body.clearApiKey === true) {
    data.textApiKeyEnc = null
  } else if (typeof body.textApiKey === 'string' && body.textApiKey.trim() && !isMaskedValue(body.textApiKey)) {
    try {
      data.textApiKeyEnc = encryptNewSecret(body.textApiKey)
    } catch (caught: unknown) {
      return NextResponse.json(
        { error: caught instanceof Error ? caught.message : '加密失败' },
        { status: 400 }
      )
    }
  }

  if (body.textParams !== undefined) {
    if (body.textParams === null || body.textParams === '') {
      data.textParams = Prisma.DbNull
    } else if (typeof body.textParams === 'object' && !Array.isArray(body.textParams)) {
      data.textParams = body.textParams as Prisma.InputJsonValue
    } else if (typeof body.textParams === 'string') {
      try {
        const parsed = JSON.parse(body.textParams)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('not object')
        }
        data.textParams = parsed as Prisma.InputJsonValue
      } catch {
        return NextResponse.json({ error: '模型扩展参数必须是合法 JSON 对象' }, { status: 400 })
      }
    }
  }

  try {
    const updated = await prisma.rssSource.update({ where: { id }, data })
    const { textApiKeyEnc, ...rest } = updated
    const plain = textApiKeyEnc ? safeDecrypt(textApiKeyEnc, 'RssSource.textApiKeyEnc') : ''
    return NextResponse.json({
      success: true,
      source: { ...rest, textApiKey: plain ? maskSecret(plain) : '', hasCustomApiKey: Boolean(textApiKeyEnc) },
    })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || '更新 RSS 源失败' }, { status: 400 })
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
    await prisma.rssSource.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || '删除 RSS 源失败' }, { status: 500 })
  }
}
