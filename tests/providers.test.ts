import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCloudflareRunUrl,
  extractResponseText,
  fitUserPrompt,
  resolveTextModel,
} from '../lib/providers/models'
import { runTextModel } from '../lib/providers/text'
import { detectImageFormat, generateDigestImage, validateImageSize } from '../lib/providers/image'
import type { ImageModelConfig, TextModelConfig } from '../lib/providers/types'

const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
])

test('buildCloudflareRunUrl preserves slashes in Workers AI model path', () => {
  const url = buildCloudflareRunUrl('acct-123', '@cf/google/gemma-4-26b-a4b-it')
  assert.equal(
    url,
    'https://api.cloudflare.com/client/v4/accounts/acct-123/ai/run/%40cf/google/gemma-4-26b-a4b-it'
  )
})

test('resolveTextModel drops baseUrl, apiKey, and params when switching providers', () => {
  const base: TextModelConfig = {
    provider: 'openai-compatible',
    model: 'gpt-4o-mini',
    baseUrl: 'https://relay.example.com/v1',
    apiKey: 'secret-old',
    params: { foo: 1 },
  }
  const resolved = resolveTextModel(base, {
    provider: 'moss',
    model: 'moss-chat',
  })
  assert.equal(resolved.provider, 'moss')
  assert.equal(resolved.model, 'moss-chat')
  assert.equal(resolved.baseUrl, undefined)
  assert.equal(resolved.apiKey, undefined)
  assert.equal(resolved.params, undefined)
})

test('extractResponseText supports Cloudflare REST envelope and OpenAI chat payload', () => {
  assert.equal(
    extractResponseText({ success: true, result: { response: 'hello cf' } }),
    'hello cf'
  )
  assert.equal(
    extractResponseText({ choices: [{ message: { content: 'hello openai' } }] }),
    'hello openai'
  )
})

test('fitUserPrompt keeps short input untouched and truncates oversized UTF-8 input safely', () => {
  const short = fitUserPrompt('sys', '短内容', 4096, 1024)
  assert.equal(short.truncated, false)
  assert.equal(short.text, '短内容')

  const long = fitUserPrompt('sys', '中'.repeat(800), 2200, 1024)
  assert.equal(long.truncated, true)
  assert.match(long.text, /素材超出输入预算，后续内容已截断/)
})

test('runTextModel routes cloudflare, moss, and openai-compatible properly', async () => {
  const calls: Array<{ url: string; auth: string | null }> = []
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const headers = new Headers(init?.headers)
    calls.push({ url, auth: headers.get('authorization') })
    if (url.includes('api.cloudflare.com')) {
      return new Response(JSON.stringify({ success: true, result: { response: 'cf-ok' } }))
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: 'oa-ok' } }] }))
  }) as typeof fetch

  const env = {
    CLOUDFLARE_ACCOUNT_ID: 'acc',
    CLOUDFLARE_API_TOKEN: 'cf-tok',
    MOSS_API_KEY: 'moss-key',
    OPENAI_API_KEY: 'oa-key',
  }

  const cf = await runTextModel(
    { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it' },
    [{ role: 'user', content: 'hi' }],
    { env, fetchImpl: mockFetch }
  )
  assert.equal(cf, 'cf-ok')

  const moss = await runTextModel(
    { provider: 'moss', model: 'moss-1' },
    [{ role: 'user', content: 'hi' }],
    { env, fetchImpl: mockFetch }
  )
  assert.equal(moss, 'oa-ok')

  const oa = await runTextModel(
    { provider: 'openai-compatible', model: 'gpt-4o-mini', baseUrl: 'https://relay.test/v1' },
    [{ role: 'user', content: 'hi' }],
    { env, fetchImpl: mockFetch }
  )
  assert.equal(oa, 'oa-ok')

  assert.equal(calls[0].auth, 'Bearer cf-tok')
  assert.equal(calls[1].url, 'https://api.mosi.cn/v1/chat/completions')
  assert.equal(calls[2].url, 'https://relay.test/v1/chat/completions')
})

test('validateImageSize enforces MOSS multiples of 16 and detects PNG signature', () => {
  assert.ok(validateImageSize('1024x1536', 'moss'))
  assert.equal(validateImageSize('1000x1000', 'moss'), undefined)
  assert.ok(validateImageSize('auto', 'openai-compatible'))
  assert.equal(validateImageSize('auto', 'moss'), undefined)
  assert.equal(detectImageFormat(TINY_PNG), 'png')
})

test('generateDigestImage skips when remaining budget is below threshold and supports Cloudflare binary response', async () => {
  const textCfg: TextModelConfig = {
    provider: 'openai-compatible',
    model: 'gpt-4o-mini',
    apiKey: 'k',
  }
  const imgCfg: ImageModelConfig = {
    enabled: true,
    provider: 'cloudflare',
    model: '@cf/leonardo/lucid-origin',
    accountId: 'acc',
    apiKey: 'cf-tok',
    steps: 20,
    size: '1024x1024',
    timeoutMs: 60_000,
    stylePrompt: 'comic',
    promptEnhance: false,
  }

  const skipped = await generateDigestImage(
    [{ title: 'Big release', summary: 'Details' }],
    textCfg,
    imgCfg,
    { deadlineAt: Date.now() + 5000, minBudgetMs: 25_000 }
  )
  assert.equal(skipped, undefined)

  const mockFetch = (async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('chat/completions')) {
      return new Response(JSON.stringify({ choices: [{ message: { content: '一只友善的机器人在清晨送报。' } }] }))
    }
    return new Response(TINY_PNG, { headers: { 'content-type': 'image/png' } })
  }) as typeof fetch

  const result = await generateDigestImage(
    [{ title: 'Big release', summary: 'Details' }],
    textCfg,
    imgCfg,
    { fetchImpl: mockFetch }
  )
  assert.equal(result?.format, 'png')
  assert.equal(result?.base64, Buffer.from(TINY_PNG).toString('base64'))
})
