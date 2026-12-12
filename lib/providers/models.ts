import type { EnvRecord, ImageModelConfig, ModelProvider, TextModelConfig } from './types'

export const MOSS_DEFAULT_BASE_URL = 'https://api.mosi.cn/v1'
export const OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1'
export const CLOUDFLARE_API_BASE_URL = 'https://api.cloudflare.com/client/v4'

export function isModelProvider(value: unknown): value is ModelProvider {
  return value === 'cloudflare' || value === 'moss' || value === 'openai-compatible'
}

export function normalizeProvider(value: unknown, fallback: ModelProvider = 'openai-compatible'): ModelProvider {
  return isModelProvider(value) ? value : fallback
}

/** 读取环境变量；支持自定义 secret 名称。 */
export function readEnv(env: EnvRecord, name: string): string | undefined {
  const value = env[name]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

/** 文本模型：源级配置覆盖全局配置。切换供应商时不继承上一家的地址、Key 与专属参数。 */
export function resolveTextModel(
  base: TextModelConfig,
  override?: Partial<TextModelConfig>
): TextModelConfig {
  if (!override) return { ...base }

  const cleanedOverride: Partial<TextModelConfig> = {}
  for (const [key, value] of Object.entries(override) as Array<[keyof TextModelConfig, unknown]>) {
    if (value !== undefined) {
      ;(cleanedOverride as Record<string, unknown>)[key] = value
    }
  }

  const merged: TextModelConfig = { ...base, ...cleanedOverride }
  if (cleanedOverride.provider && cleanedOverride.provider !== base.provider) {
    if (cleanedOverride.baseUrl === undefined) merged.baseUrl = undefined
    if (cleanedOverride.apiKey === undefined) merged.apiKey = undefined
    if (cleanedOverride.apiKeyEnv === undefined) merged.apiKeyEnv = undefined
    if (cleanedOverride.params === undefined) merged.params = undefined
  }
  return merged
}

/** 生图配置：局部覆盖全局配置。切换供应商时不继承上一家的地址、Key 与专属参数。 */
export function resolveImageModelConfig(
  base: ImageModelConfig,
  override?: Partial<ImageModelConfig>
): ImageModelConfig {
  if (!override) return { ...base }
  const merged: ImageModelConfig = { ...base, ...override }
  if (override.provider && override.provider !== base.provider) {
    if (override.baseUrl === undefined) merged.baseUrl = undefined
    if (override.apiKey === undefined) merged.apiKey = undefined
    if (override.apiKeyEnv === undefined) merged.apiKeyEnv = undefined
    if (override.params === undefined) merged.params = undefined
  }
  return merged
}

/** 直接 Key > apiKeyEnv > 默认环境变量候选列表。 */
export function resolveApiKey(
  config: { apiKey?: string; apiKeyEnv?: string },
  env: EnvRecord,
  defaultEnvs: string | string[] = []
): string | undefined {
  const direct = config.apiKey?.trim()
  if (direct) return direct

  if (config.apiKeyEnv) {
    return readEnv(env, config.apiKeyEnv)
  }

  const candidates = Array.isArray(defaultEnvs) ? defaultEnvs : [defaultEnvs]
  for (const name of candidates) {
    const value = readEnv(env, name)
    if (value) return value
  }
  return undefined
}

/** 拼接接口地址。baseUrl 可以只写到 /v1，也可以直接写完整 endpoint。 */
export function buildEndpoint(
  baseUrl: string | undefined,
  path: string,
  fallback?: string
): string | undefined {
  const base = (baseUrl?.trim() || fallback?.trim() || '').replace(/\/+$/, '')
  if (!base) return undefined
  if (base.endsWith(path)) return base
  return `${base}${path}`
}

/** 拼接 Cloudflare Workers AI REST 调用地址，保留模型名中的斜杠分段。 */
export function buildCloudflareRunUrl(
  accountId: string | undefined,
  model: string,
  baseUrl?: string
): string | undefined {
  const trimmedBase = baseUrl?.trim().replace(/\/+$/, '')
  if (trimmedBase && trimmedBase.includes('/ai/run/')) {
    return trimmedBase
  }
  const cleanAccount = accountId?.trim()
  const cleanModel = model.trim().replace(/^\/+/, '')
  if (!cleanAccount || !cleanModel) return undefined
  const encodedModel = cleanModel
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
  const apiRoot = trimmedBase || CLOUDFLARE_API_BASE_URL
  return `${apiRoot}/accounts/${encodeURIComponent(cleanAccount)}/ai/run/${encodedModel}`
}

/** 兼容 Cloudflare Workers AI REST、MOSS 与 OpenAI 兼容接口的文本响应结构。 */
export function extractResponseText(response: unknown): string | undefined {
  if (typeof response === 'string') return response
  if (!response || typeof response !== 'object') return undefined

  const resp = response as Record<string, unknown>
  if (resp.result !== undefined) {
    const nested = extractResponseText(resp.result)
    if (nested !== undefined) return nested
  }
  if (typeof resp.response === 'string') return resp.response
  if (typeof resp.text === 'string') return resp.text
  if (Array.isArray(resp.choices) && resp.choices.length > 0) {
    const firstChoice = resp.choices[0] as Record<string, unknown>
    const message = firstChoice.message as { content?: unknown } | undefined
    if (typeof message?.content === 'string') return message.content
    if (Array.isArray(message?.content)) {
      const joined = message.content
        .map((part) => (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
          ? (part as { text: string }).text
          : ''))
        .join('')
      if (joined) return joined
    }
    if (typeof firstChoice.text === 'string') return firstChoice.text
  }
  return undefined
}

/**
 * UTF-8 字节数作为保守 token 估算，保留系统指令、输出空间与 1024 余量。
 * 移植自 Paperboy fitUserPrompt，按 Unicode 字符边界截断。
 */
export function fitUserPrompt(
  system: string,
  user: string,
  context: number,
  output: number
): { text: string; truncated: boolean } {
  if (!Number.isSafeInteger(context) || !Number.isSafeInteger(output) || context <= 0 || output <= 0) {
    throw new Error('Invalid AI context or output token budget')
  }
  const encoder = new TextEncoder()
  const budget = context - output - 1024 - encoder.encode(system).length
  const marker = '\n[素材超出输入预算，后续内容已截断；仅总结可见内容。]'
  const markerBytes = encoder.encode(marker).length
  if (budget < markerBytes) {
    throw new Error('AI context budget is too small for instructions and output')
  }
  if (encoder.encode(user).length <= budget) {
    return { text: user, truncated: false }
  }
  let used = 0
  let end = 0
  for (const character of user) {
    const size = encoder.encode(character).length
    if (used + size > budget - markerBytes) break
    used += size
    end += character.length
  }
  return { text: user.slice(0, end) + marker, truncated: true }
}

export function formatModelLabel(config: { provider: ModelProvider; model: string }): string {
  return `${config.provider}:${config.model}`
}
