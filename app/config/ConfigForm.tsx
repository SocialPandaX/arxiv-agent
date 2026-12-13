'use client'

import { useEffect, useState } from 'react'
import { InfoTip } from '@/app/components/ItemControls'

type ConfigState = Record<string, string>

const PROVIDERS = [
  { value: 'openai-compatible', label: 'OpenAI 兼容接口' },
  { value: 'moss', label: 'MOSS' },
  { value: 'cloudflare', label: 'Cloudflare Workers AI' },
] as const

const WEEKDAYS = [
  { value: '0', label: '周日' },
  { value: '1', label: '周一' },
  { value: '2', label: '周二' },
  { value: '3', label: '周三' },
  { value: '4', label: '周四' },
  { value: '5', label: '周五' },
  { value: '6', label: '周六' },
]

export default function ConfigForm() {
  const [config, setConfig] = useState<ConfigState>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let active = true
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : {}))
      .then((data) => {
        if (!active) return
        setConfig(data || {})
        setLoading(false)
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  function setField(key: string, value: string) {
    setConfig((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMessage(null)

    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        if (data.config) setConfig(data.config)
        setMessage({ ok: true, text: '已保存' })
      } else {
        setMessage({ ok: false, text: data.error || '保存失败' })
      }
    } catch {
      setMessage({ ok: false, text: '保存失败' })
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="text-sm text-gray-500">加载中...</div>

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="bg-white border border-gray-200 rounded-xl shadow-xs p-6 space-y-4">
        <h3 className="text-sm font-semibold text-gray-900">邮件与校准</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>收件邮箱</span>
              <InfoTip text="多个地址用逗号分隔；留空回退环境变量 EMAIL_TO。" />
            </label>
            <input
              type="text"
              value={config.email_to || ''}
              onChange={(e) => setField('email_to', e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>发件邮箱</span>
              <InfoTip text="留空回退环境变量 RESEND_FROM_EMAIL。" />
            </label>
            <input
              type="text"
              value={config.email_from || ''}
              onChange={(e) => setField('email_from', e.target.value)}
              placeholder="paperboy@yourdomain.com"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">周报发送日</label>
            <select
              value={config.weekly_digest_day || '0'}
              onChange={(e) => setField('weekly_digest_day', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
            >
              {WEEKDAYS.map((w) => (
                <option key={w.value} value={w.value}>
                  每{w.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>单封重大邮件上限</span>
              <InfoTip text="单封 [重大] 邮件最多展开条数，超出部分引导至网页查看。" />
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={config.major_email_limit || '5'}
              onChange={(e) => setField('major_email_limit', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1 text-sm text-gray-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.weekly_digest_enabled !== 'false'}
              onChange={(e) => setField('weekly_digest_enabled', String(e.target.checked))}
              className="rounded border-gray-300"
            />
            <span>启用每周周报</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={config.few_shot_calibration_enabled !== 'false'}
              onChange={(e) => setField('few_shot_calibration_enabled', String(e.target.checked))}
              className="rounded border-gray-300"
            />
            <span>启用人工纠偏校准</span>
            <InfoTip text="分别抽取最近最多 10 条资讯与论文的人工调级样本，作为 few-shot 注入分级 Prompt。" />
          </label>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl shadow-xs p-6 space-y-4">
        <div className="flex items-center gap-1.5">
          <h3 className="text-sm font-semibold text-gray-900">供应商凭据</h3>
          <InfoTip text="密钥框显示脱敏值；输入新值才会加密覆盖（需配置 ENCRYPTION_KEY），留空或保持原样则沿用现有密文或环境变量。" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>OpenAI 兼容 Base URL</span>
              <InfoTip text="留空回退 OPENAI_BASE_URL。" />
            </label>
            <input
              type="text"
              value={config.openai_base_url || ''}
              onChange={(e) => setField('openai_base_url', e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>OpenAI 兼容 API Key</span>
              <InfoTip text="回退环境变量 OPENAI_API_KEY 或 TEXT_API_KEY。" />
            </label>
            <input
              type="password"
              value={config.openai_api_key || ''}
              onChange={(e) => setField('openai_api_key', e.target.value)}
              placeholder="sk-..."
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">MOSS Base URL</label>
            <input
              type="text"
              value={config.moss_base_url || ''}
              onChange={(e) => setField('moss_base_url', e.target.value)}
              placeholder="https://api.mosi.cn/v1"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>MOSS API Key</span>
              <InfoTip text="回退环境变量 MOSS_API_KEY。" />
            </label>
            <input
              type="password"
              value={config.moss_api_key || ''}
              onChange={(e) => setField('moss_api_key', e.target.value)}
              placeholder="输入新密钥更新"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>Cloudflare Account ID</span>
              <InfoTip text="32 位账户 ID，回退 CLOUDFLARE_ACCOUNT_ID。" />
            </label>
            <input
              type="text"
              value={config.cloudflare_account_id || ''}
              onChange={(e) => setField('cloudflare_account_id', e.target.value)}
              placeholder="32 位账户 ID"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>Cloudflare API Token</span>
              <InfoTip text="需具备 Workers AI Read 权限；回退 CLOUDFLARE_API_TOKEN。" />
            </label>
            <input
              type="password"
              value={config.cloudflare_api_token || ''}
              onChange={(e) => setField('cloudflare_api_token', e.target.value)}
              placeholder="输入新 Token 更新"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl shadow-xs p-6 space-y-4">
        <h3 className="text-sm font-semibold text-gray-900">场景默认文本模型</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(
            [
              ['paper_provider', 'summary_model', '论文摘要与分级', 'gpt-4o-mini'],
              ['analysis_provider', 'analysis_model', 'PDF 全文分析', 'gpt-4o'],
              ['rss_provider', 'rss_model', 'RSS 默认拆解', '@cf/google/gemma-4-26b-a4b-it'],
              ['digest_provider', 'digest_model', '简报汇总与去重', 'gpt-4o-mini'],
            ] as const
          ).map(([provKey, modelKey, label, placeholder]) => (
            <div key={modelKey} className="p-3.5 rounded-lg border border-gray-200 space-y-2">
              <p className="text-xs font-medium text-gray-800">{label}</p>
              <select
                value={config[provKey] || 'openai-compatible'}
                onChange={(e) => setField(provKey, e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md bg-white"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={config[modelKey] || ''}
                onChange={(e) => setField(modelKey, e.target.value)}
                placeholder={placeholder}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md font-mono"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>RSS 上下文窗口</span>
              <InfoTip text="可选；填写后按 UTF-8 字节估算输入预算并截断提示，留空不检查。" />
            </label>
            <input
              type="number"
              value={config.rss_context_window || ''}
              onChange={(e) => setField('rss_context_window', e.target.value)}
              placeholder="262144"
              className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">RSS 输出预算</label>
            <input
              type="number"
              value={config.rss_max_tokens || '8192'}
              onChange={(e) => setField('rss_max_tokens', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">RSS 温度</label>
            <input
              type="number"
              step="0.1"
              min={0}
              max={2}
              value={config.rss_temperature || '0.3'}
              onChange={(e) => setField('rss_temperature', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-semibold text-gray-900">邮件配图</h3>
            <InfoTip text="仅在发送重大告警或周报邮件时生成并 CID 内嵌，网页不持久化；超时、失败或剩余预算不足自动降级纯文字。" />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={config.image_enabled === 'true'}
              onChange={(e) => setField('image_enabled', String(e.target.checked))}
              className="rounded border-gray-300"
            />
            <span>启用</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">生图供应商</label>
            <select
              value={config.image_provider || 'openai-compatible'}
              onChange={(e) => setField('image_provider', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
            >
              {PROVIDERS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">生图模型</label>
            <input
              type="text"
              value={config.image_model || ''}
              onChange={(e) => setField('image_model', e.target.value)}
              placeholder="gpt-image-2.6"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">生图 Base URL</label>
            <input
              type="text"
              value={config.image_base_url || ''}
              onChange={(e) => setField('image_base_url', e.target.value)}
              placeholder="留空继承供应商默认地址"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>独立生图 API Key</span>
              <InfoTip text="可选；回退环境变量 IMAGE_API_KEY 或对应供应商密钥。" />
            </label>
            <input
              type="password"
              value={config.image_api_key || ''}
              onChange={(e) => setField('image_api_key', e.target.value)}
              placeholder="可选"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">尺寸</label>
            <input
              type="text"
              value={config.image_size || '1024x1536'}
              onChange={(e) => setField('image_size', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
              <span>步数</span>
              <InfoTip text="仅用于 MOSS 的 num_inference_steps。" />
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={config.image_steps || '25'}
              onChange={(e) => setField('image_steps', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">超时（ms）</label>
            <input
              type="number"
              min={5000}
              max={260000}
              value={config.image_timeout_ms || '180000'}
              onChange={(e) => setField('image_timeout_ms', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={config.image_prompt_enhance === 'true'}
            onChange={(e) => setField('image_prompt_enhance', String(e.target.checked))}
            className="rounded border-gray-300"
          />
          <span>MOSS 提示词改写（prompt_enhance）</span>
        </label>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">画风提示词</label>
          <textarea
            rows={2}
            value={config.image_style_prompt || ''}
            onChange={(e) => setField('image_style_prompt', e.target.value)}
            className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
          />
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
            <span>扩展参数 JSON</span>
            <InfoTip text='可选 JSON 对象，例如 Cloudflare 的 {"width":1024,"height":1536,"num_steps":25} 或 {"response_format":"b64_json"}。' />
          </label>
          <input
            type="text"
            value={config.image_params || ''}
            onChange={(e) => setField('image_params', e.target.value)}
            placeholder='{"response_format":"b64_json"}'
            className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg font-mono"
          />
        </div>
      </div>

      {message && (
        <div
          className={`text-sm px-4 py-2.5 rounded-lg border ${
            message.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {message.text}
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className="px-5 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-50"
      >
        {saving ? '保存中...' : '保存配置'}
      </button>
    </form>
  )
}
