export type ModelProvider = 'cloudflare' | 'moss' | 'openai-compatible'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface TextModelConfig {
  provider: ModelProvider
  model: string
  baseUrl?: string
  apiKey?: string
  apiKeyEnv?: string
  accountId?: string
  maxTokens?: number
  temperature?: number
  timeoutMs?: number
  params?: Record<string, unknown>
}

export interface ImageModelConfig {
  enabled: boolean
  provider: ModelProvider
  model: string
  baseUrl?: string
  apiKey?: string
  apiKeyEnv?: string
  accountId?: string
  steps: number
  size: string
  timeoutMs: number
  stylePrompt: string
  promptEnhance: boolean
  params?: Record<string, unknown>
}

export interface ImageSourceSummary {
  title: string
  summary: string
  kind?: 'news' | 'paper'
  sourceLabel?: string
}

export interface DigestImage {
  base64: string
  alt: string
  format: 'png' | 'jpeg' | 'webp'
}

export interface DigestModelInfo {
  summaryModel: string
  imageModel: string
}

export interface StoredImageRef {
  url?: string
  key?: string
}

export interface ImageStorageAdapter {
  save(digestId: string, image: DigestImage): Promise<StoredImageRef | null>
}

export type EnvRecord = Record<string, string | undefined>
