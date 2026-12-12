import {
  buildCloudflareRunUrl,
  buildEndpoint,
  MOSS_DEFAULT_BASE_URL,
  readEnv,
  resolveApiKey,
} from './models'
import { runTextModel } from './text'
import type {
  DigestImage,
  EnvRecord,
  ImageModelConfig,
  ImageSourceSummary,
  ModelProvider,
  TextModelConfig,
} from './types'

const MAX_PROMPT_CHARS = 4000
const MAX_IMAGE_BYTES = 8_250_000
const DEFAULT_MIN_BUDGET_MS = 25_000
const MOSS_NEGATIVE_PROMPT =
  'text, letters, words, caption, typography, poster, infographic, nsfw, worst quality, bad anatomy, watermark, jpeg artifact'

interface ImagePayload {
  base64?: string
  url?: string
  bytes?: Uint8Array
}

function truncateText(value: string, maxChars: number): string {
  const chars = Array.from(value)
  return chars.length <= maxChars ? value : chars.slice(0, maxChars).join('')
}

function stripDataUrl(value: string): string {
  if (!value.startsWith('data:')) return value
  const comma = value.indexOf(',')
  return comma === -1 ? value : value.slice(comma + 1)
}

function decodeBase64(value: string): Uint8Array {
  const normalized = stripDataUrl(value).replace(/\s+/g, '')
  if (normalized.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4) {
    throw new Error('image_exceeds_size_limit')
  }
  const buf = Buffer.from(normalized, 'base64')
  if (buf.length === 0) {
    throw new Error('invalid_base64')
  }
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
}

export function detectImageFormat(bytes: Uint8Array): DigestImage['format'] | undefined {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png'
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg'
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp'
  }
  return undefined
}

export function validateImageSize(
  size: string,
  provider: ModelProvider
): { width?: number; height?: number } | undefined {
  if (size === 'auto' && provider !== 'moss') return {}
  const match = /^(\d+)x(\d+)$/.exec(size)
  if (!match) return undefined
  const width = Number(match[1])
  const height = Number(match[2])
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return undefined
  }
  if (provider === 'moss') {
    if (
      width < 256 ||
      width > 2048 ||
      height < 256 ||
      height > 2048 ||
      width % 16 !== 0 ||
      height % 16 !== 0 ||
      width * height > 2_097_152
    ) {
      return undefined
    }
  } else if (width > 8192 || height > 8192) {
    return undefined
  }
  return { width, height }
}

export function parseImagePayload(payload: unknown): ImagePayload | undefined {
  if (!payload || typeof payload !== 'object') return undefined
  const obj = payload as Record<string, unknown>

  if (obj.result !== undefined) {
    const nested = parseImagePayload(obj.result)
    if (nested) return nested
  }

  const data = obj.data
  if (Array.isArray(data) && data.length > 0) {
    const first = data[0] as Record<string, unknown> | undefined
    if (first && typeof first === 'object') {
      if (typeof first.b64_json === 'string' && first.b64_json) {
        return { base64: stripDataUrl(first.b64_json) }
      }
      if (typeof first.base64 === 'string' && first.base64) {
        return { base64: stripDataUrl(first.base64) }
      }
      if (typeof first.image === 'string' && first.image) {
        return { base64: stripDataUrl(first.image) }
      }
      if (typeof first.url === 'string' && first.url) {
        return { url: first.url }
      }
    }
  }

  if (typeof obj.b64_json === 'string' && obj.b64_json) {
    return { base64: stripDataUrl(obj.b64_json) }
  }
  if (typeof obj.base64 === 'string' && obj.base64) {
    return { base64: stripDataUrl(obj.base64) }
  }
  if (typeof obj.image === 'string' && obj.image) {
    return { base64: stripDataUrl(obj.image) }
  }
  if (Array.isArray(obj.images) && typeof obj.images[0] === 'string' && obj.images[0]) {
    return { base64: stripDataUrl(obj.images[0]) }
  }
  if (typeof obj.url === 'string' && obj.url) {
    return { url: obj.url }
  }
  return undefined
}

function buildFallbackScene(items: ImageSourceSummary[]): string {
  const first = items[0]
  const detail = first.summary
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
  return `用轻松的画面表现本期最重要的一条动态：${first.title}。${detail}`
}

async function createImageBrief(
  items: ImageSourceSummary[],
  textConfig: TextModelConfig,
  env: EnvRecord,
  deadlineAt?: number,
  fetchImpl?: typeof fetch
): Promise<string | undefined> {
  if (items.length === 0) return undefined
  const facts = items
    .slice(0, 8)
    .map((s, i) => {
      const text = s.summary
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300)
      return `${i + 1}. ${s.title}\n${text}`
    })
    .join('\n\n')

  const systemPrompt = [
    '你是一位漫画分镜编辑，负责把资讯或科研进展变成轻松、易读的单幅漫画画面。',
    '从给定素材中挑选 1 条最重要、最适合用画面表达的事件，用中文写一段 80–150 字的画面描述。',
    '只描述场景、角色、动作、表情、关键道具和氛围；不要写标题、说明文字、排版、分镜编号或对话。',
    '不要编造素材中没有的事实、数字或结论，不要把不确定的信息写成已确认。',
    '只输出画面描述本身，不要开场白、解释或 Markdown。',
  ].join('\n')

  try {
    const brief = await runTextModel(
      textConfig,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `素材：\n\n${facts}` },
      ],
      { maxTokens: 500, temperature: 0.7, timeoutMs: 30_000, deadlineAt, env, fetchImpl }
    )
    if (!brief) return undefined
    return brief
      .replace(/^(画面描述|场景描述)[:：]\s*/, '')
      .replace(/\s+/g, ' ')
      .slice(0, 800)
  } catch (error) {
    console.warn('[Image] Image brief failed; using compact fallback.', {
      model: textConfig.model,
      error: error instanceof Error ? error.name : 'Error',
    })
    return undefined
  }
}

async function requestMossImage(
  config: ImageModelConfig,
  prompt: string,
  size: string,
  timeoutMs: number,
  env: EnvRecord,
  fetchFn: typeof fetch
): Promise<ImagePayload | undefined> {
  const endpoint = buildEndpoint(config.baseUrl, '/images/generations', MOSS_DEFAULT_BASE_URL)
  if (!endpoint) throw new Error('missing_base_url')
  const apiKey = resolveApiKey(config, env, ['MOSS_API_KEY'])
  if (!apiKey) throw new Error('missing_api_key')

  const body: Record<string, unknown> = {
    model: config.model,
    prompt,
    negative_prompt: MOSS_NEGATIVE_PROMPT,
    prompt_enhance: config.promptEnhance,
    size,
    n: 1,
    num_inference_steps: config.steps,
    response_format: 'url',
    output_watermark: { enabled: false },
    ...(config.params || {}),
  }
  body.model = config.model
  body.prompt = prompt

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`http_${response.status}`)

  try {
    return parseImagePayload(await response.json())
  } catch {
    throw new Error('invalid_response_json')
  }
}

async function requestOpenAIImage(
  config: ImageModelConfig,
  prompt: string,
  size: string,
  timeoutMs: number,
  env: EnvRecord,
  fetchFn: typeof fetch
): Promise<ImagePayload | undefined> {
  const endpoint = buildEndpoint(config.baseUrl, '/images/generations')
  if (!endpoint) throw new Error('missing_base_url')
  const apiKey = resolveApiKey(config, env, ['IMAGE_API_KEY', 'OPENAI_API_KEY'])
  if (!apiKey) throw new Error('missing_api_key')

  const body: Record<string, unknown> = {
    model: config.model,
    prompt,
    n: 1,
    size,
    ...(config.params || {}),
  }
  body.model = config.model
  body.prompt = prompt

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`http_${response.status}`)

  try {
    return parseImagePayload(await response.json())
  } catch {
    throw new Error('invalid_response_json')
  }
}

async function requestCloudflareImage(
  config: ImageModelConfig,
  prompt: string,
  timeoutMs: number,
  env: EnvRecord,
  fetchFn: typeof fetch
): Promise<ImagePayload | undefined> {
  const accountId = config.accountId?.trim() || readEnv(env, 'CLOUDFLARE_ACCOUNT_ID')
  const endpoint = buildCloudflareRunUrl(accountId, config.model, config.baseUrl)
  if (!endpoint) throw new Error('missing_cloudflare_account_id')
  const apiToken = resolveApiKey(config, env, ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_AI_TOKEN'])
  if (!apiToken) throw new Error('missing_cloudflare_api_token')

  const body: Record<string, unknown> = {
    ...(config.params || {}),
    prompt,
  }
  body.prompt = prompt

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`http_${response.status}`)

  const contentType = response.headers.get('content-type') || ''
  if (contentType.startsWith('image/')) {
    return { bytes: new Uint8Array(await response.arrayBuffer()) }
  }
  try {
    return parseImagePayload(await response.json())
  } catch {
    throw new Error('invalid_response_json')
  }
}

async function downloadImage(
  url: string,
  timeoutMs: number,
  fetchFn: typeof fetch
): Promise<Uint8Array> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('invalid_image_url')
  }
  if (parsed.protocol !== 'https:') throw new Error('invalid_image_url')

  const response = await fetchFn(parsed.toString(), {
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`image_download_http_${response.status}`)

  const contentLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
    throw new Error('image_exceeds_size_limit')
  }
  return new Uint8Array(await response.arrayBuffer())
}

export interface GenerateImageOptions {
  alt?: string
  deadlineAt?: number
  minBudgetMs?: number
  env?: EnvRecord
  fetchImpl?: typeof fetch
}

/**
 * 仅在重大告警或周报发信时调用；完整支持 moss / openai-compatible / cloudflare。
 * 剩余预算不足、失败或超时时自动返回 undefined，由调用方降级纯文字邮件。
 */
export async function generateDigestImage(
  items: ImageSourceSummary[],
  textConfig: TextModelConfig,
  imageConfig: ImageModelConfig,
  options?: GenerateImageOptions
): Promise<DigestImage | undefined> {
  if (!imageConfig.enabled || items.length === 0) return undefined

  const env = options?.env ?? (process.env as EnvRecord)
  const fetchFn = options?.fetchImpl ?? fetch
  const minBudgetMs = options?.minBudgetMs ?? DEFAULT_MIN_BUDGET_MS
  const startedAt = Date.now()

  if (options?.deadlineAt !== undefined && options.deadlineAt - startedAt < minBudgetMs) {
    console.warn('[Image] Insufficient remaining execution budget; sending text only.', {
      remainingMs: options.deadlineAt - startedAt,
      minBudgetMs,
    })
    return undefined
  }

  const configuredTimeout = imageConfig.timeoutMs ?? 180_000
  const effectiveDeadline =
    options?.deadlineAt !== undefined
      ? Math.min(startedAt + configuredTimeout, options.deadlineAt)
      : startedAt + configuredTimeout

  const remainingMs = () => effectiveDeadline - Date.now()
  const model = imageConfig.model
  let stage = 'configuration'
  let reason: string | undefined

  try {
    if (!model) {
      reason = 'missing_image_model'
      throw new Error(reason)
    }
    if (!['moss', 'openai-compatible', 'cloudflare'].includes(imageConfig.provider)) {
      reason = 'unsupported_image_provider'
      throw new Error(reason)
    }
    if (!Number.isFinite(configuredTimeout) || configuredTimeout <= 0) {
      reason = 'invalid_timeout'
      throw new Error(reason)
    }

    const size = imageConfig.size || '1024x1536'
    if (!validateImageSize(size, imageConfig.provider)) {
      reason = 'invalid_image_size'
      throw new Error(reason)
    }
    if (imageConfig.provider === 'moss') {
      if (
        !Number.isSafeInteger(imageConfig.steps) ||
        imageConfig.steps <= 0 ||
        imageConfig.steps > 100
      ) {
        reason = 'invalid_image_steps'
        throw new Error(reason)
      }
    }

    stage = 'brief'
    const briefDeadline =
      remainingMs() > minBudgetMs ? Date.now() + Math.min(30_000, remainingMs() - minBudgetMs) : undefined
    const brief = briefDeadline
      ? await createImageBrief(items, textConfig, env, briefDeadline, fetchFn)
      : undefined
    const scene = brief ?? buildFallbackScene(items)
    const prompt = truncateText(
      [scene, imageConfig.stylePrompt || '', '画面不出现文字、标题、表格或排版。']
        .filter(Boolean)
        .join('\n\n'),
      MAX_PROMPT_CHARS
    )

    stage = 'request'
    const reqTimeout = remainingMs()
    if (reqTimeout < 5000) {
      reason = 'insufficient_budget'
      throw new Error(reason)
    }

    console.log('[Image] Generation started.', {
      model,
      provider: imageConfig.provider,
      timeoutMs: reqTimeout,
      size,
      steps: imageConfig.steps,
    })

    let payload: ImagePayload | undefined
    switch (imageConfig.provider) {
      case 'moss':
        payload = await requestMossImage(imageConfig, prompt, size, reqTimeout, env, fetchFn)
        break
      case 'openai-compatible':
        payload = await requestOpenAIImage(imageConfig, prompt, size, reqTimeout, env, fetchFn)
        break
      case 'cloudflare':
        payload = await requestCloudflareImage(imageConfig, prompt, reqTimeout, env, fetchFn)
        break
    }

    stage = 'image-download'
    let bytes: Uint8Array
    if (payload?.url) {
      const dlTimeout = remainingMs()
      if (dlTimeout <= 0) throw new Error('timeout')
      bytes = await downloadImage(payload.url, dlTimeout, fetchFn)
    } else if (payload?.base64) {
      bytes = decodeBase64(payload.base64)
    } else if (payload?.bytes) {
      bytes = payload.bytes
    } else {
      reason = 'missing_image_data'
      throw new Error(reason)
    }

    if (bytes.length === 0) {
      reason = 'missing_image_data'
      throw new Error(reason)
    }
    if (bytes.length > MAX_IMAGE_BYTES) {
      reason = 'image_exceeds_size_limit'
      throw new Error(reason)
    }

    stage = 'image-validation'
    const format = detectImageFormat(bytes)
    if (!format) {
      reason = 'unsupported_image_format'
      throw new Error(reason)
    }

    const base64 = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
    console.log('[Image] Generation succeeded.', {
      model,
      provider: imageConfig.provider,
      elapsedMs: Date.now() - startedAt,
      bytes: bytes.length,
      format,
    })
    return { base64, alt: options?.alt || 'Paperboy 重点插画', format }
  } catch (error) {
    if (!reason && error instanceof Error && error.name === 'TimeoutError') {
      reason = 'timeout'
    }
    const message = error instanceof Error ? error.message : ''
    if (!reason && /^[a-z][a-z0-9_]*$/.test(message)) reason = message
    console.warn('[Image] Generation failed; sending text only.', {
      model,
      provider: imageConfig.provider,
      stage,
      elapsedMs: Date.now() - startedAt,
      error: error instanceof Error ? error.name : 'Error',
      reason,
    })
    return undefined
  }
}
