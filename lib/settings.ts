import prisma from './db'
import { decryptSecret, encryptSecret } from './crypto'
import { DEFAULT_AI_EVENING_SOURCE, DEFAULT_IMAGE_STYLE_PROMPT, DEFAULT_PROMPTS } from './defaults'
import {
  MOSS_DEFAULT_BASE_URL,
  normalizeProvider,
  OPENAI_DEFAULT_BASE_URL,
  resolveTextModel,
} from './providers/models'
import type { ImageModelConfig, ModelProvider, TextModelConfig } from './providers/types'

export const KEY_MASK_PREFIX = '••••••••'
const RSS_SEEDED_FLAG_KEY = 'rss_sources_seeded_v1'

export const SECRET_CONFIG_KEYS = [
  'openai_api_key',
  'moss_api_key',
  'cloudflare_api_token',
  'image_api_key',
] as const

export type SecretConfigKey = (typeof SECRET_CONFIG_KEYS)[number]

export const PUBLIC_CONFIG_KEYS = [
  // 通知与简报
  'email_to',
  'email_from',
  'weekly_digest_enabled',
  'weekly_digest_day',
  'major_email_limit',
  'few_shot_calibration_enabled',
  // 供应商公共接入
  'openai_base_url',
  'moss_base_url',
  'cloudflare_account_id',
  // 场景默认模型
  'paper_provider',
  'summary_model',
  'analysis_provider',
  'analysis_model',
  'rss_provider',
  'rss_model',
  'rss_context_window',
  'rss_max_tokens',
  'rss_temperature',
  'digest_provider',
  'digest_model',
  // 全局配图设置（仅重大告警 / 周报触发，随邮件内嵌）
  'image_enabled',
  'image_provider',
  'image_model',
  'image_base_url',
  'image_size',
  'image_steps',
  'image_timeout_ms',
  'image_prompt_enhance',
  'image_style_prompt',
  'image_params',
  // 历史兼容键
  'arxiv_query',
  'arxiv_max_results',
  'email_subject_template',
] as const

export const ALL_EDITABLE_CONFIG_KEYS: string[] = [
  ...PUBLIC_CONFIG_KEYS,
  ...SECRET_CONFIG_KEYS,
]

export const SECRET_ENV_FALLBACKS: Record<SecretConfigKey, string[]> = {
  openai_api_key: ['OPENAI_API_KEY', 'TEXT_API_KEY'],
  moss_api_key: ['MOSS_API_KEY'],
  cloudflare_api_token: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_AI_TOKEN'],
  image_api_key: ['IMAGE_API_KEY'],
}

export function isSecretKey(key: string): key is SecretConfigKey {
  return (SECRET_CONFIG_KEYS as readonly string[]).includes(key)
}

export function isMaskedValue(value: string): boolean {
  return value.startsWith(KEY_MASK_PREFIX)
}

export function maskSecret(plain: string): string {
  const trimmed = plain.trim()
  if (!trimmed) return ''
  return `${KEY_MASK_PREFIX}${trimmed.slice(-4)}`
}

export function safeDecrypt(stored: string | null | undefined, label: string): string {
  if (!stored) return ''
  try {
    return decryptSecret(stored).trim()
  } catch {
    console.error(`Failed to decrypt ${label}; falling back to environment variable if configured.`)
    return ''
  }
}

export function encryptNewSecret(plaintext: string): string {
  if (!process.env.ENCRYPTION_KEY) {
    throw new Error('保存 API Key 需要先设置 ENCRYPTION_KEY 环境变量（用于加密存储）')
  }
  return encryptSecret(plaintext.trim())
}

export function getDefaultConfigValue(key: string): string {
  switch (key) {
    case 'weekly_digest_enabled':
      return 'true'
    case 'weekly_digest_day':
      return '0' // 周日（Asia/Shanghai）
    case 'major_email_limit':
      return '5'
    case 'few_shot_calibration_enabled':
      return 'true'
    case 'moss_base_url':
      return MOSS_DEFAULT_BASE_URL
    case 'paper_provider':
    case 'analysis_provider':
    case 'digest_provider':
      return 'openai-compatible'
    case 'summary_model':
    case 'digest_model':
      return 'gpt-4o-mini'
    case 'analysis_model':
      return 'gpt-4o'
    case 'rss_provider':
      return 'cloudflare'
    case 'rss_model':
      return '@cf/google/gemma-4-26b-a4b-it'
    case 'rss_context_window':
      return ''
    case 'rss_max_tokens':
      return '8192'
    case 'rss_temperature':
      return '0.3'
    case 'image_enabled':
      return 'true'
    case 'image_provider':
      return 'openai-compatible'
    case 'image_model':
      return 'gpt-image-2.6'
    case 'image_size':
      return '1024x1536'
    case 'image_steps':
      return '25'
    case 'image_timeout_ms':
      return '180000'
    case 'image_prompt_enhance':
      return 'false'
    case 'image_style_prompt':
      return DEFAULT_IMAGE_STYLE_PROMPT
    case 'image_params':
      return ''
    case 'arxiv_query':
      return 'cat:cs.AI'
    case 'arxiv_max_results':
      return '50'
    default:
      return ''
  }
}

function envFallbackForPublicKey(key: string): string {
  switch (key) {
    case 'email_to':
      return process.env.EMAIL_TO || ''
    case 'email_from':
      return process.env.RESEND_FROM_EMAIL || process.env.EMAIL_FROM || ''
    case 'openai_base_url':
      return process.env.OPENAI_BASE_URL || ''
    case 'cloudflare_account_id':
      return process.env.CLOUDFLARE_ACCOUNT_ID || ''
    default:
      return ''
  }
}

function firstEnv(names: string[]): string {
  for (const name of names) {
    const val = process.env[name]?.trim()
    if (val) return val
  }
  return ''
}

function parseOptionalInt(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const n = Number(trimmed)
  return Number.isSafeInteger(n) && n > 0 ? n : undefined
}

function parseOptionalFloat(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const n = Number(trimmed)
  return Number.isFinite(n) && n >= 0 && n <= 2 ? n : undefined
}

export function parseJsonObject(raw: unknown): Record<string, unknown> | undefined {
  if (!raw) return undefined
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return undefined
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      return undefined
    }
  }
  return undefined
}

export interface AppSettings {
  raw: Record<string, string>
  emailTo: string
  emailFrom: string
  weeklyDigestEnabled: boolean
  weeklyDigestDay: number
  majorEmailLimit: number
  fewShotCalibrationEnabled: boolean
  cloudflareAccountId: string
  cloudflareApiToken: string
  openaiBaseUrl: string
  openaiApiKey: string
  mossBaseUrl: string
  mossApiKey: string
  imageApiKey: string
}

export async function getAppSettings(): Promise<AppSettings> {
  const rows = await prisma.config.findMany({
    where: { key: { in: ALL_EDITABLE_CONFIG_KEYS } },
  })
  const dbMap = new Map(rows.map((r) => [r.key, r.value]))
  const raw: Record<string, string> = {}

  for (const key of PUBLIC_CONFIG_KEYS) {
    const dbVal = dbMap.get(key)
    raw[key] = dbVal !== undefined && dbVal !== '' ? dbVal : envFallbackForPublicKey(key) || getDefaultConfigValue(key)
  }

  const readSecret = (key: SecretConfigKey): string => {
    const decrypted = safeDecrypt(dbMap.get(key), key)
    return decrypted || firstEnv(SECRET_ENV_FALLBACKS[key])
  }

  const weeklyDay = Number(raw.weekly_digest_day)
  const majorLimit = Number(raw.major_email_limit)

  return {
    raw,
    emailTo: raw.email_to.trim(),
    emailFrom: raw.email_from.trim(),
    weeklyDigestEnabled: raw.weekly_digest_enabled !== 'false',
    weeklyDigestDay: Number.isInteger(weeklyDay) && weeklyDay >= 0 && weeklyDay <= 6 ? weeklyDay : 0,
    majorEmailLimit: Number.isInteger(majorLimit) && majorLimit >= 1 && majorLimit <= 20 ? majorLimit : 5,
    fewShotCalibrationEnabled: raw.few_shot_calibration_enabled !== 'false',
    cloudflareAccountId: raw.cloudflare_account_id.trim(),
    cloudflareApiToken: readSecret('cloudflare_api_token'),
    openaiBaseUrl: raw.openai_base_url.trim() || OPENAI_DEFAULT_BASE_URL,
    openaiApiKey: readSecret('openai_api_key'),
    mossBaseUrl: raw.moss_base_url.trim() || MOSS_DEFAULT_BASE_URL,
    mossApiKey: readSecret('moss_api_key'),
    imageApiKey: readSecret('image_api_key'),
  }
}

export async function getMaskedConfigForClient(): Promise<Record<string, string>> {
  const rows = await prisma.config.findMany({
    where: { key: { in: ALL_EDITABLE_CONFIG_KEYS } },
  })
  const dbMap = new Map(rows.map((r) => [r.key, r.value]))
  const result: Record<string, string> = {}

  for (const key of PUBLIC_CONFIG_KEYS) {
    const dbVal = dbMap.get(key)
    result[key] =
      dbVal !== undefined && dbVal !== ''
        ? dbVal
        : envFallbackForPublicKey(key) || getDefaultConfigValue(key)
  }

  for (const key of SECRET_CONFIG_KEYS) {
    const dbVal = dbMap.get(key)
    const plain = dbVal ? safeDecrypt(dbVal, key) : firstEnv(SECRET_ENV_FALLBACKS[key])
    result[key] = plain ? maskSecret(plain) : ''
  }

  return result
}

function providerCredentials(
  provider: ModelProvider,
  settings: AppSettings,
  forImage = false
): { baseUrl?: string; apiKey?: string; accountId?: string } {
  if (provider === 'cloudflare') {
    return {
      accountId: settings.cloudflareAccountId || undefined,
      apiKey: settings.cloudflareApiToken || undefined,
    }
  }
  if (provider === 'moss') {
    return {
      baseUrl: settings.mossBaseUrl || MOSS_DEFAULT_BASE_URL,
      apiKey: settings.mossApiKey || undefined,
    }
  }
  return {
    baseUrl: forImage
      ? settings.raw.image_base_url?.trim() || settings.openaiBaseUrl
      : settings.openaiBaseUrl,
    apiKey: forImage
      ? settings.imageApiKey || settings.openaiApiKey || undefined
      : settings.openaiApiKey || undefined,
  }
}

export type TextScenario = 'paper' | 'analysis' | 'rss' | 'digest'

export function buildScenarioTextConfig(
  scenario: TextScenario,
  settings: AppSettings,
  modelOverride?: string
): TextModelConfig {
  const providerKey =
    scenario === 'paper'
      ? 'paper_provider'
      : scenario === 'analysis'
        ? 'analysis_provider'
        : scenario === 'rss'
          ? 'rss_provider'
          : 'digest_provider'
  const modelKey =
    scenario === 'paper'
      ? 'summary_model'
      : scenario === 'analysis'
        ? 'analysis_model'
        : scenario === 'rss'
          ? 'rss_model'
          : 'digest_model'

  const provider = normalizeProvider(settings.raw[providerKey], 'openai-compatible')
  const model = modelOverride?.trim() || settings.raw[modelKey]?.trim() || getDefaultConfigValue(modelKey)
  const creds = providerCredentials(provider, settings, false)

  return {
    provider,
    model,
    baseUrl: creds.baseUrl,
    apiKey: creds.apiKey,
    accountId: creds.accountId,
    maxTokens: scenario === 'rss' ? parseOptionalInt(settings.raw.rss_max_tokens) : undefined,
    temperature: scenario === 'rss' ? parseOptionalFloat(settings.raw.rss_temperature) ?? 0.3 : 0.3,
  }
}

export function buildSourceTextConfig(
  source: {
    textProvider: string | null
    textModel: string | null
    textBaseUrl: string | null
    textApiKeyEnc: string | null
    aiMaxTokens: number | null
    aiTemperature: number | null
    textParams: unknown
  },
  settings: AppSettings
): TextModelConfig {
  const base = buildScenarioTextConfig('rss', settings)
  const overrideProvider = source.textProvider ? normalizeProvider(source.textProvider) : undefined
  const effectiveProvider = overrideProvider ?? base.provider
  const creds = providerCredentials(effectiveProvider, settings, false)
  const sourceKey = safeDecrypt(source.textApiKeyEnc, 'RssSource.textApiKeyEnc') || undefined

  const merged = resolveTextModel(base, {
    provider: overrideProvider,
    model: source.textModel?.trim() || undefined,
    baseUrl: source.textBaseUrl?.trim() || creds.baseUrl,
    apiKey: sourceKey || creds.apiKey,
    accountId: creds.accountId,
    maxTokens: source.aiMaxTokens ?? undefined,
    temperature: source.aiTemperature ?? undefined,
    params: parseJsonObject(source.textParams),
  })

  if (!merged.accountId && effectiveProvider === 'cloudflare') {
    merged.accountId = creds.accountId
  }
  return merged
}

export function buildGlobalImageConfig(settings: AppSettings): ImageModelConfig {
  const provider = normalizeProvider(settings.raw.image_provider, 'openai-compatible')
  const creds = providerCredentials(provider, settings, true)
  const steps = parseOptionalInt(settings.raw.image_steps) ?? 25
  const timeoutMs = parseOptionalInt(settings.raw.image_timeout_ms) ?? 180_000

  return {
    enabled: settings.raw.image_enabled === 'true',
    provider,
    model: settings.raw.image_model.trim(),
    baseUrl: settings.raw.image_base_url.trim() || creds.baseUrl,
    apiKey: creds.apiKey,
    accountId: creds.accountId,
    steps,
    size: settings.raw.image_size.trim() || '1024x1536',
    timeoutMs,
    stylePrompt: settings.raw.image_style_prompt || DEFAULT_IMAGE_STYLE_PROMPT,
    promptEnhance: settings.raw.image_prompt_enhance === 'true',
    params: parseJsonObject(settings.raw.image_params),
  }
}

export function resolveEffectiveContextWindow(
  sourceWindow: number | null | undefined,
  settings: AppSettings
): number | undefined {
  if (sourceWindow && Number.isSafeInteger(sourceWindow) && sourceWindow > 0) {
    return sourceWindow
  }
  return parseOptionalInt(settings.raw.rss_context_window)
}

export async function ensureDefaultPrompts(): Promise<void> {
  await prisma.prompt.createMany({
    data: DEFAULT_PROMPTS,
    skipDuplicates: true,
  })
}

export async function loadPromptText(name: string): Promise<string> {
  const existing = await prisma.prompt.findUnique({ where: { name } })
  if (existing) return existing.content
  const fallback = DEFAULT_PROMPTS.find((p) => p.name === name)
  if (!fallback) {
    throw new Error(`Prompt not found: ${name}`)
  }
  await prisma.prompt.upsert({
    where: { name },
    update: {},
    create: { name: fallback.name, content: fallback.content },
  })
  return fallback.content
}

/** 仅在首次初始化时预置导入《AI晚报》，后续用户若手动删除不会反复重建。 */
export async function ensureDefaultRssSources(): Promise<void> {
  const seeded = await prisma.config.findUnique({ where: { key: RSS_SEEDED_FLAG_KEY } })
  if (seeded) return

  const count = await prisma.rssSource.count()
  if (count === 0) {
    await prisma.rssSource.upsert({
      where: { url: DEFAULT_AI_EVENING_SOURCE.url },
      update: {},
      create: { ...DEFAULT_AI_EVENING_SOURCE },
    })
  }
  await prisma.config.upsert({
    where: { key: RSS_SEEDED_FLAG_KEY },
    update: { value: new Date().toISOString() },
    create: { key: RSS_SEEDED_FLAG_KEY, value: new Date().toISOString() },
  })
}

export function getRecipientList(emailTo: string): string[] {
  return emailTo
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item))
}

export function getBeijingDateParts(date: Date): {
  year: number
  month: number
  day: number
  weekday: number
  isoDate: string
  shortDate: string
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  })
  const parts = formatter.formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value || ''
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  }
  const year = Number(get('year'))
  const month = Number(get('month'))
  const day = Number(get('day'))
  const mm = String(month).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  return {
    year,
    month,
    day,
    weekday: weekdayMap[get('weekday')] ?? 0,
    isoDate: `${year}-${mm}-${dd}`,
    shortDate: `${mm}/${dd}`,
  }
}

export function getBeijingDayStartUtc(date: Date): Date {
  const { isoDate } = getBeijingDateParts(date)
  return new Date(`${isoDate}T00:00:00+08:00`)
}
