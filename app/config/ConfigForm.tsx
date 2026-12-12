'use client'

import { useEffect, useState } from 'react'

type ConfigState = Record<string, string>

const PROVIDERS = [
  { value: 'openai-compatible', label: 'OpenAI 兼容接口' },
  { value: 'moss', label: 'MOSS (api.mosi.cn)' },
  { value: 'cloudflare', label: 'Cloudflare Workers AI (REST)' },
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
    fetch('/api/config')
      .then((res) => res.json())
      .then((data) => {
        setConfig(data || {})
        setLoading(false)
      })
      .catch(() => setLoading(false))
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
        setMessage({ ok: true, text: '配置已保存（密钥已加密存储）' })
      } else {
        setMessage({ ok: false, text: data.error || '保存失败' })
      }
    } catch {
      setMessage({ ok: false, text: '保存失败，请检查网络或服务端日志' })
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="text-sm text-slate-500">加载中...</div>

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">合并邮件与校准策略（Resend）</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              全局收件邮箱（多个用逗号分隔）
            </label>
            <input
              type="text"
              value={config.email_to || ''}
              onChange={(e) => setField('email_to', e.target.value)}
              placeholder="you@example.com（留空则回退环境变量 EMAIL_TO）"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              发件邮箱（From）
            </label>
            <input
              type="text"
              value={config.email_from || ''}
              onChange={(e) => setField('email_from', e.target.value)}
              placeholder="paperboy@yourdomain.com（回退 RESEND_FROM_EMAIL）"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              周报发送星期（北京时间 20:30）
            </label>
            <select
              value={config.weekly_digest_day || '0'}
              onChange={(e) => setField('weekly_digest_day', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {WEEKDAYS.map((w) => (
                <option key={w.value} value={w.value}>
                  每{w.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              单封 [重大] 邮件最多展开条数
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={config.major_email_limit || '5'}
              onChange={(e) => setField('major_email_limit', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1 text-sm">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.weekly_digest_enabled !== 'false'}
              onChange={(e) => setField('weekly_digest_enabled', String(e.target.checked))}
              className="rounded border-slate-300"
            />
            <span>启用每周精简周报邮件</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.few_shot_calibration_enabled !== 'false'}
              onChange={(e) => setField('few_shot_calibration_enabled', String(e.target.checked))}
              className="rounded border-slate-300"
            />
            <span>将最近最多 10 条人工纠偏自动注入分级 Prompt（资讯/论文分开）</span>
          </label>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">三供应商接入凭据</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            密钥框显示脱敏值；输入新值才会加密覆盖（需配置 ENCRYPTION_KEY），保持原样或留空则沿用现有密文或环境变量。
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              OpenAI 兼容 Base URL
            </label>
            <input
              type="text"
              value={config.openai_base_url || ''}
              onChange={(e) => setField('openai_base_url', e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              OpenAI 兼容 API Key（回退 OPENAI_API_KEY / TEXT_API_KEY）
            </label>
            <input
              type="password"
              value={config.openai_api_key || ''}
              onChange={(e) => setField('openai_api_key', e.target.value)}
              placeholder="sk-..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">MOSS Base URL</label>
            <input
              type="text"
              value={config.moss_base_url || ''}
              onChange={(e) => setField('moss_base_url', e.target.value)}
              placeholder="https://api.mosi.cn/v1"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              MOSS API Key（回退 MOSS_API_KEY）
            </label>
            <input
              type="password"
              value={config.moss_api_key || ''}
              onChange={(e) => setField('moss_api_key', e.target.value)}
              placeholder="输入新密钥更新"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Cloudflare Account ID（回退 CLOUDFLARE_ACCOUNT_ID）
            </label>
            <input
              type="text"
              value={config.cloudflare_account_id || ''}
              onChange={(e) => setField('cloudflare_account_id', e.target.value)}
              placeholder="32 位账户 ID"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Cloudflare API Token（需 Workers AI 权限）
            </label>
            <input
              type="password"
              value={config.cloudflare_api_token || ''}
              onChange={(e) => setField('cloudflare_api_token', e.target.value)}
              placeholder="回退 CLOUDFLARE_API_TOKEN"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">各场景默认文本模型</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(
            [
              ['paper_provider', 'summary_model', 'arXiv 论文摘要与分级', 'gpt-4o-mini'],
              ['analysis_provider', 'analysis_model', '论文 PDF 全文深入分析', 'gpt-4o'],
              ['rss_provider', 'rss_model', 'RSS 默认拆解与分级（单源可覆盖）', '@cf/google/gemma-4-26b-a4b-it'],
              ['digest_provider', 'digest_model', '综合简报 / 周报 / 72h 去重', 'gpt-4o-mini'],
            ] as const
          ).map(([provKey, modelKey, label, placeholder]) => (
            <div key={modelKey} className="p-3.5 rounded-lg border border-slate-200 space-y-2">
              <p className="text-xs font-medium text-slate-800">{label}</p>
              <select
                value={config[provKey] || 'openai-compatible'}
                onChange={(e) => setField(provKey, e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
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
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              RSS 默认上下文窗口（可选）
            </label>
            <input
              type="number"
              value={config.rss_context_window || ''}
              onChange={(e) => setField('rss_context_window', e.target.value)}
              placeholder="例如 262144（留空不检查）"
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              RSS 默认输出 token 预算
            </label>
            <input
              type="number"
              value={config.rss_max_tokens || '8192'}
              onChange={(e) => setField('rss_max_tokens', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">RSS 默认温度</label>
            <input
              type="number"
              step="0.1"
              min={0}
              max={2}
              value={config.rss_temperature || '0.3'}
              onChange={(e) => setField('rss_temperature', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">邮件漫画配图（仅重大告警 / 周报生成）</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              图片仅通过 CID 内嵌进邮件，不在网页持久化；超时、失败或剩余函数预算不足时自动降级纯文字。
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={config.image_enabled === 'true'}
              onChange={(e) => setField('image_enabled', String(e.target.checked))}
              className="rounded border-slate-300"
            />
            <span>启用配图</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">生图供应商</label>
            <select
              value={config.image_provider || 'openai-compatible'}
              onChange={(e) => setField('image_provider', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {PROVIDERS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">生图模型</label>
            <input
              type="text"
              value={config.image_model || ''}
              onChange={(e) => setField('image_model', e.target.value)}
              placeholder="gpt-image-2.6 / moss-image-sft-1.0 / @cf/leonardo/lucid-origin"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              生图 Base URL（可选覆盖）
            </label>
            <input
              type="text"
              value={config.image_base_url || ''}
              onChange={(e) => setField('image_base_url', e.target.value)}
              placeholder="OpenAI 兼容中转站地址，留空继承供应商默认"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              独立生图 API Key（回退 IMAGE_API_KEY / 供应商 Key）
            </label>
            <input
              type="password"
              value={config.image_api_key || ''}
              onChange={(e) => setField('image_api_key', e.target.value)}
              placeholder="仅 openai-compatible 需单独填时设置"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">尺寸（MOSS / OpenAI）</label>
            <input
              type="text"
              value={config.image_size || '1024x1536'}
              onChange={(e) => setField('image_size', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">步数（仅 MOSS）</label>
            <input
              type="number"
              min={1}
              max={100}
              value={config.image_steps || '25'}
              onChange={(e) => setField('image_steps', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">超时毫秒</label>
            <input
              type="number"
              min={5000}
              max={260000}
              value={config.image_timeout_ms || '180000'}
              onChange={(e) => setField('image_timeout_ms', e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={config.image_prompt_enhance === 'true'}
            onChange={(e) => setField('image_prompt_enhance', String(e.target.checked))}
            className="rounded border-slate-300"
          />
          <span>开启 MOSS 智能提示词改写（prompt_enhance）</span>
        </label>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">画风提示词</label>
          <textarea
            rows={2}
            value={config.image_style_prompt || ''}
            onChange={(e) => setField('image_style_prompt', e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            扩展参数 JSON（可选，例如 Cloudflare 的 width / height / num_steps 或 response_format）
          </label>
          <input
            type="text"
            value={config.image_params || ''}
            onChange={(e) => setField('image_params', e.target.value)}
            placeholder='{"response_format":"b64_json"}'
            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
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
        className="px-5 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-50"
      >
        {saving ? '保存中...' : '保存全局配置'}
      </button>
    </form>
  )
}
