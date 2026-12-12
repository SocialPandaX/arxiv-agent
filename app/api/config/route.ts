import { NextRequest, NextResponse } from 'next/server'
import { requireApiAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import {
  ALL_EDITABLE_CONFIG_KEYS,
  encryptNewSecret,
  getMaskedConfigForClient,
  isMaskedValue,
  isSecretKey,
} from '@/lib/settings'

export async function GET() {
  const denied = await requireApiAuth()
  if (denied) return denied
  const result = await getMaskedConfigForClient()
  return NextResponse.json(result)
}

export async function POST(request: NextRequest) {
  const denied = await requireApiAuth()
  if (denied) return denied

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>

  if (typeof body.image_params === 'string' && body.image_params.trim()) {
    try {
      const parsed = JSON.parse(body.image_params)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return NextResponse.json({ error: '生图扩展参数必须是 JSON 对象' }, { status: 400 })
      }
    } catch {
      return NextResponse.json({ error: '生图扩展参数必须是合法 JSON 对象' }, { status: 400 })
    }
  }

  const encryptedUpdates = new Map<string, string>()
  for (const key of ALL_EDITABLE_CONFIG_KEYS) {
    if (!isSecretKey(key)) continue
    const raw = body[key]
    if (typeof raw === 'string' && raw.trim() && !isMaskedValue(raw)) {
      try {
        encryptedUpdates.set(key, encryptNewSecret(raw))
      } catch (caught: unknown) {
        return NextResponse.json(
          { error: caught instanceof Error ? caught.message : '加密失败' },
          { status: 400 }
        )
      }
    }
  }

  for (const key of ALL_EDITABLE_CONFIG_KEYS) {
    if (body[key] === undefined) continue
    if (isSecretKey(key)) {
      const clearFlag = body[`clear_${key}`] === true
      if (clearFlag) {
        await prisma.config.deleteMany({ where: { key } })
        continue
      }
      const enc = encryptedUpdates.get(key)
      if (!enc) continue
      await prisma.config.upsert({
        where: { key },
        update: { value: enc },
        create: { key, value: enc },
      })
      continue
    }

    await prisma.config.upsert({
      where: { key },
      update: { value: String(body[key]) },
      create: { key, value: String(body[key]) },
    })
  }

  const updated = await getMaskedConfigForClient()
  return NextResponse.json({ success: true, config: updated })
}
