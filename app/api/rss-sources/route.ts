import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import { safeHttpUrl } from '@/lib/grading'
import { isModelProvider } from '@/lib/providers/models'
import {
  encryptNewSecret,
  ensureDefaultRssSources,
  isMaskedValue,
  maskSecret,
  safeDecrypt,
} from '@/lib/settings'

function serializeSource<
  T extends {
    textApiKeyEnc: string | null
  },
>(source: T) {
  const { textApiKeyEnc, ...rest } = source
  const plain = textApiKeyEnc ? safeDecrypt(textApiKeyEnc, 'RssSource.textApiKeyEnc') : ''
  return {
    ...rest,
    textApiKey: plain ? maskSecret(plain) : '',
    hasCustomApiKey: Boolean(textApiKeyEnc),
  }
}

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

function parseTextParamsInput(val: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (val === undefined || val === null || val === '') return Prisma.DbNull
  if (typeof val === 'object' && !Array.isArray(val)) return val as Prisma.InputJsonValue
  if (typeof val === 'string') {
    const parsed = JSON.parse(val)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('模型扩展参数必须是 JSON 对象')
    }
    return parsed as Prisma.InputJsonValue
  }
  throw new Error('模型扩展参数必须是 JSON 对象')
}

export async function GET() {
  const denied = await requireApiAuth()
  if (denied) return denied

  await ensureDefaultRssSources()
  const sources = await prisma.rssSource.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      _count: { select: { entries: true, newsItems: true } },
    },
  })

  return NextResponse.json({ sources: sources.map(serializeSource) })
}

export async function POST(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const url = safeHttpUrl(body.url)
  if (!name || !url) {
    return NextResponse.json({ error: '名称和合法的 HTTP/HTTPS RSS 地址为必填项' }, { status: 400 })
  }

  const mode = body.mode === 'article' ? 'article' : 'digest'
  const textProvider =
    typeof body.textProvider === 'string' && body.textProvider.trim()
      ? isModelProvider(body.textProvider.trim())
        ? body.textProvider.trim()
        : null
      : null
  if (typeof body.textProvider === 'string' && body.textProvider.trim() && !textProvider) {
    return NextResponse.json({ error: '不支持的模型供应商' }, { status: 400 })
  }

  let textApiKeyEnc: string | null = null
  if (typeof body.textApiKey === 'string' && body.textApiKey.trim() && !isMaskedValue(body.textApiKey)) {
    try {
      textApiKeyEnc = encryptNewSecret(body.textApiKey)
    } catch (caught: unknown) {
      return NextResponse.json(
        { error: caught instanceof Error ? caught.message : '加密失败' },
        { status: 400 }
      )
    }
  }

  let textParams: Prisma.InputJsonValue | typeof Prisma.DbNull = Prisma.DbNull
  try {
    textParams = parseTextParamsInput(body.textParams)
  } catch (caught: unknown) {
    return NextResponse.json(
      { error: caught instanceof Error ? caught.message : 'JSON 参数格式错误' },
      { status: 400 }
    )
  }

  try {
    const created = await prisma.rssSource.create({
      data: {
        name,
        url,
        mode,
        maxItems: Math.min(30, Math.max(1, Number(body.maxItems) || 5)),
        filterRecentOnly: body.filterRecentOnly !== false,
        enabled: body.enabled !== false,
        textProvider,
        textModel: typeof body.textModel === 'string' && body.textModel.trim() ? body.textModel.trim() : null,
        textBaseUrl: typeof body.textBaseUrl === 'string' && body.textBaseUrl.trim() ? body.textBaseUrl.trim() : null,
        textApiKeyEnc,
        aiContextWindow: parseOptionalPositiveInt(body.aiContextWindow),
        aiMaxTokens: parseOptionalPositiveInt(body.aiMaxTokens),
        aiTemperature: parseOptionalTemp(body.aiTemperature),
        textParams,
        systemPrompt: typeof body.systemPrompt === 'string' && body.systemPrompt.trim() ? body.systemPrompt.trim() : null,
        userPromptTemplate:
          typeof body.userPromptTemplate === 'string' && body.userPromptTemplate.trim()
            ? body.userPromptTemplate.trim()
            : null,
      },
    })
    return NextResponse.json({ success: true, source: serializeSource(created) })
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    return NextResponse.json({ error: message || '创建 RSS 源失败' }, { status: 400 })
  }
}
