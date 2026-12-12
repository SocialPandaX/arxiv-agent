import {
  buildCloudflareRunUrl,
  buildEndpoint,
  extractResponseText,
  MOSS_DEFAULT_BASE_URL,
  OPENAI_DEFAULT_BASE_URL,
  readEnv,
  resolveApiKey,
} from './models'
import type { ChatMessage, EnvRecord, TextModelConfig } from './types'

export interface TextCallOverrides {
  maxTokens?: number
  temperature?: number
  timeoutMs?: number
  deadlineAt?: number
  env?: EnvRecord
  fetchImpl?: typeof fetch
}

function resolveTimeoutMs(configTimeout?: number, overrides?: TextCallOverrides): number {
  let timeout = overrides?.timeoutMs ?? configTimeout ?? 120_000
  if (overrides?.deadlineAt !== undefined) {
    const remaining = overrides.deadlineAt - Date.now()
    if (remaining <= 0) {
      throw new Error('text_deadline_exceeded')
    }
    timeout = Math.min(timeout, remaining)
  }
  return Math.max(1000, timeout)
}

interface HttpError extends Error {
  status?: number
}

function makeHttpError(message: string, status: number): HttpError {
  const err = new Error(message) as HttpError
  err.status = status
  return err
}

/**
 * 统一三供应商文本调用：
 * - cloudflare: Workers AI 官方 REST endpoint
 * - moss: OpenAI 兼容接口（默认 https://api.mosi.cn/v1）
 * - openai-compatible: 任意 OpenAI 兼容 /chat/completions
 */
export async function runTextModel(
  config: TextModelConfig,
  messages: ChatMessage[],
  overrides?: TextCallOverrides
): Promise<string> {
  const env = overrides?.env ?? (process.env as EnvRecord)
  const fetchFn = overrides?.fetchImpl ?? fetch
  const maxTokens = overrides?.maxTokens ?? config.maxTokens
  const temperature = overrides?.temperature ?? config.temperature ?? 0.3
  const timeoutMs = resolveTimeoutMs(config.timeoutMs, overrides)

  if (!config.model?.trim()) {
    throw new Error('missing_text_model')
  }

  if (config.provider === 'cloudflare') {
    const accountId = config.accountId?.trim() || readEnv(env, 'CLOUDFLARE_ACCOUNT_ID')
    const endpoint = buildCloudflareRunUrl(accountId, config.model, config.baseUrl)
    if (!endpoint) throw new Error('missing_cloudflare_account_id')
    const apiToken = resolveApiKey(config, env, ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_AI_TOKEN'])
    if (!apiToken) throw new Error('missing_cloudflare_api_token')

    const body: Record<string, unknown> = {
      ...(config.params || {}),
      messages,
      temperature,
    }
    if (maxTokens !== undefined) body.max_tokens = maxTokens

    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw makeHttpError(
        `cloudflare_text_http_${response.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`,
        response.status
      )
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new Error('text_invalid_response')
    }

    if (
      payload &&
      typeof payload === 'object' &&
      (payload as { success?: unknown }).success === false
    ) {
      const errors = (payload as { errors?: Array<{ message?: string }> }).errors
      const msg = errors?.[0]?.message || 'cloudflare_text_error'
      throw new Error(`cloudflare_text_error: ${msg}`)
    }

    const text = extractResponseText(payload)
    if (text === undefined) throw new Error('unexpected_text_response')
    return text.trim()
  }

  const endpoint = buildEndpoint(
    config.baseUrl,
    '/chat/completions',
    config.provider === 'moss' ? MOSS_DEFAULT_BASE_URL : OPENAI_DEFAULT_BASE_URL
  )
  if (!endpoint) throw new Error('missing_base_url')

  const apiKey = resolveApiKey(
    config,
    env,
    config.provider === 'moss' ? ['MOSS_API_KEY'] : ['OPENAI_API_KEY', 'TEXT_API_KEY']
  )
  if (!apiKey) throw new Error('missing_api_key')

  const body: Record<string, unknown> = {
    ...(config.params || {}),
    model: config.model,
    messages,
    temperature,
  }
  if (maxTokens !== undefined) body.max_tokens = maxTokens

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw makeHttpError(
      `text_http_${response.status} (${config.provider}/${config.model})${detail ? `: ${detail.slice(0, 200)}` : ''}`,
      response.status
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error('text_invalid_response')
  }

  const text = extractResponseText(payload)
  if (text === undefined) throw new Error('unexpected_text_response')
  return text.trim()
}
