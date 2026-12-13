'use client'

import { useEffect, useState } from 'react'

interface RssSourceItem {
  id: string
  name: string
  url: string
  mode: 'digest' | 'article'
  maxItems: number
  filterRecentOnly: boolean
  enabled: boolean
  textProvider: string | null
  textModel: string | null
  textBaseUrl: string | null
  textApiKey: string
  hasCustomApiKey: boolean
  aiContextWindow: number | null
  aiMaxTokens: number | null
  aiTemperature: number | null
  textParams: unknown
  systemPrompt: string | null
  userPromptTemplate: string | null
  _count?: { entries: number; newsItems: number }
}

interface SourceForm {
  name: string
  url: string
  mode: 'digest' | 'article'
  maxItems: string
  filterRecentOnly: boolean
  enabled: boolean
  textProvider: string
  textModel: string
  textBaseUrl: string
  textApiKey: string
  clearApiKey: boolean
  aiContextWindow: string
  aiMaxTokens: string
  aiTemperature: string
  textParams: string
  systemPrompt: string
  userPromptTemplate: string
}

const EMPTY_FORM: SourceForm = {
  name: '',
  url: '',
  mode: 'digest',
  maxItems: '3',
  filterRecentOnly: true,
  enabled: true,
  textProvider: '',
  textModel: '',
  textBaseUrl: '',
  textApiKey: '',
  clearApiKey: false,
  aiContextWindow: '',
  aiMaxTokens: '',
  aiTemperature: '',
  textParams: '',
  systemPrompt: '',
  userPromptTemplate: '',
}

export default function RssSourceManager() {
  const [sources, setSources] = useState<RssSourceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<SourceForm>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function reloadSources() {
    const res = await fetch('/api/rss-sources')
    if (res.ok) {
      const data = await res.json()
      setSources(data.sources || [])
    }
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    fetch('/api/rss-sources')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return
        if (data) setSources(data.sources || [])
        setLoading(false)
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  function startCreate() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setError('')
    setShowForm(true)
  }

  function startEdit(src: RssSourceItem) {
    setEditingId(src.id)
    setForm({
      name: src.name,
      url: src.url,
      mode: src.mode === 'article' ? 'article' : 'digest',
      maxItems: String(src.maxItems),
      filterRecentOnly: src.filterRecentOnly,
      enabled: src.enabled,
      textProvider: src.textProvider || '',
      textModel: src.textModel || '',
      textBaseUrl: src.textBaseUrl || '',
      textApiKey: src.textApiKey || '',
      clearApiKey: false,
      aiContextWindow: src.aiContextWindow ? String(src.aiContextWindow) : '',
      aiMaxTokens: src.aiMaxTokens ? String(src.aiMaxTokens) : '',
      aiTemperature:
        src.aiTemperature !== null && src.aiTemperature !== undefined
          ? String(src.aiTemperature)
          : '',
      textParams: src.textParams ? JSON.stringify(src.textParams) : '',
      systemPrompt: src.systemPrompt || '',
      userPromptTemplate: src.userPromptTemplate || '',
    })
    setError('')
    setShowForm(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')

    const endpoint = editingId
      ? `/api/rss-sources/${encodeURIComponent(editingId)}`
      : '/api/rss-sources'
    const method = editingId ? 'PUT' : 'POST'
    const res = await fetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    const data = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) {
      setError(data.error || '保存失败')
      return
    }
    setShowForm(false)
    setEditingId(null)
    reloadSources()
  }

  async function handleToggle(src: RssSourceItem) {
    await fetch(`/api/rss-sources/${encodeURIComponent(src.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: src.name,
        url: src.url,
        mode: src.mode,
        maxItems: src.maxItems,
        filterRecentOnly: src.filterRecentOnly,
        enabled: !src.enabled,
        textProvider: src.textProvider || '',
        textModel: src.textModel || '',
        textBaseUrl: src.textBaseUrl || '',
        textApiKey: src.textApiKey || '',
        aiContextWindow: src.aiContextWindow ?? '',
        aiMaxTokens: src.aiMaxTokens ?? '',
        aiTemperature: src.aiTemperature ?? '',
        textParams: src.textParams ?? '',
        systemPrompt: src.systemPrompt || '',
        userPromptTemplate: src.userPromptTemplate || '',
      }),
    })
    reloadSources()
  }

  async function handleDelete(src: RssSourceItem) {
    if (!confirm(`确定删除 RSS 源「${src.name}」吗？其关联的期号与资讯记录会一并删除。`)) return
    await fetch(`/api/rss-sources/${encodeURIComponent(src.id)}`, { method: 'DELETE' })
    reloadSources()
  }

  if (loading) return <div className="text-sm text-stone-500">加载 RSS 源中...</div>

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-stone-950">RSS 资讯源</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            支持汇总型晚报（拆成多条独立事件）与普通单条文章，源级模型参数留空则继承全局 RSS 默认值
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="px-4 py-2 bg-stone-900 text-[#faf8f4] rounded-xl hover:bg-stone-800 text-xs font-medium shrink-0"
        >
          + 新建 RSS 源
        </button>
      </div>

      {sources.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
          暂无 RSS 源，点击右上角添加
        </div>
      ) : (
        <div className="space-y-3">
          {sources.map((src) => (
            <div
              key={src.id}
              className={`bg-white border border-stone-200/90 rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                !src.enabled ? 'opacity-55' : ''
              }`}
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-stone-950">{src.name}</h3>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-stone-100 text-stone-700">
                    {src.mode === 'article' ? '单条文章' : '汇总晚报'}
                  </span>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                      src.enabled
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {src.enabled ? '启用' : '禁用'}
                  </span>
                </div>
                <p className="text-xs text-stone-500 font-mono truncate">{src.url}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-400">
                  <span>上限 {src.maxItems} 篇</span>
                  <span>{src.filterRecentOnly ? '仅抓近 28 小时' : '不限时间'}</span>
                  {(src.textProvider || src.textModel) && (
                    <span className="font-mono text-stone-500">
                      模型：{src.textProvider || '继承'}/{src.textModel || '继承'}
                    </span>
                  )}
                  {src.aiContextWindow && <span>窗口 {src.aiContextWindow}</span>}
                  {src._count && (
                    <span>
                      已归档 {src._count.entries} 期 / {src._count.newsItems} 条事件
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => handleToggle(src)}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
                >
                  {src.enabled ? '禁用' : '启用'}
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(src)}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-stone-800 hover:bg-stone-100"
                >
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(src)}
                  className="px-2.5 py-1.5 rounded-lg text-red-700 hover:bg-red-50"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 bg-stone-950/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl shadow-xl border border-stone-200 p-6 w-full max-w-2xl space-y-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-editorial text-lg font-semibold text-stone-950">
              {editingId ? '编辑 RSS 源' : '新建 RSS 源'}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">源名称</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="AI晚报"
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">解析模式</label>
                <select
                  value={form.mode}
                  onChange={(e) =>
                    setForm({ ...form, mode: e.target.value === 'article' ? 'article' : 'digest' })
                  }
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl bg-white"
                >
                  <option value="digest">汇总型晚报（拆成多条独立事件）</option>
                  <option value="article">普通单条文章（每篇提炼 1 条）</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">RSS / Atom 地址</label>
              <input
                type="url"
                required
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://daily.juya.uk/rss.xml"
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl font-mono"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">单次最大抓取篇数</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={form.maxItems}
                  onChange={(e) => setForm({ ...form, maxItems: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-stone-700 mt-4">
                <input
                  type="checkbox"
                  checked={form.filterRecentOnly}
                  onChange={(e) => setForm({ ...form, filterRecentOnly: e.target.checked })}
                />
                仅取近 28 小时内条目
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-stone-700 mt-4">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                />
                启用此源
              </label>
            </div>

            <div className="border-t border-stone-100 pt-4 space-y-3">
              <p className="text-xs font-semibold text-stone-700">源级模型覆盖（全部留空则继承全局）</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-stone-600 mb-1">供应商</label>
                  <select
                    value={form.textProvider}
                    onChange={(e) => setForm({ ...form, textProvider: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl bg-white"
                  >
                    <option value="">继承全局 RSS 供应商</option>
                    <option value="cloudflare">Cloudflare Workers AI (REST)</option>
                    <option value="moss">MOSS</option>
                    <option value="openai-compatible">OpenAI 兼容接口</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-stone-600 mb-1">模型名</label>
                  <input
                    type="text"
                    value={form.textModel}
                    onChange={(e) => setForm({ ...form, textModel: e.target.value })}
                    placeholder="@cf/google/gemma-4-26b-a4b-it"
                    className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-600 mb-1">Base URL 覆盖</label>
                  <input
                    type="text"
                    value={form.textBaseUrl}
                    onChange={(e) => setForm({ ...form, textBaseUrl: e.target.value })}
                    placeholder="留空继承供应商默认地址"
                    className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-600 mb-1">API Key / Token 覆盖</label>
                  <input
                    type="password"
                    value={form.textApiKey}
                    onChange={(e) =>
                      setForm({ ...form, textApiKey: e.target.value, clearApiKey: false })
                    }
                    placeholder="脱敏保持不变；留空继承全局"
                    className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-stone-600 mb-1">上下文窗口</label>
                  <input
                    type="number"
                    value={form.aiContextWindow}
                    onChange={(e) => setForm({ ...form, aiContextWindow: e.target.value })}
                    placeholder="262144"
                    className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-600 mb-1">输出 token 预算</label>
                  <input
                    type="number"
                    value={form.aiMaxTokens}
                    onChange={(e) => setForm({ ...form, aiMaxTokens: e.target.value })}
                    placeholder="16000"
                    className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-600 mb-1">温度</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={2}
                    value={form.aiTemperature}
                    onChange={(e) => setForm({ ...form, aiTemperature: e.target.value })}
                    placeholder="0.3"
                    className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-stone-600 mb-1">扩展参数 JSON（可选）</label>
                <input
                  type="text"
                  value={form.textParams}
                  onChange={(e) => setForm({ ...form, textParams: e.target.value })}
                  placeholder='{"top_p":0.9}'
                  className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-stone-600 mb-1">
                  自定义系统提示词（可选，覆盖默认拆解提示词）
                </label>
                <textarea
                  rows={3}
                  value={form.systemPrompt}
                  onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs text-stone-600 mb-1">
                  用户提示词模板（可选，支持 {'{{title}}'} / {'{{description}}'} / {'{{content}}'}）
                </label>
                <input
                  type="text"
                  value={form.userPromptTemplate}
                  onChange={(e) => setForm({ ...form, userPromptTemplate: e.target.value })}
                  placeholder="日期: {{title}}\n内容: {{content}}"
                  className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-xl font-mono"
                />
              </div>
            </div>

            {error && <p className="text-xs text-red-700">{error}</p>}

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false)
                  setEditingId(null)
                }}
                className="flex-1 px-4 py-2 text-sm border border-stone-200 rounded-xl hover:bg-stone-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-4 py-2 text-sm font-medium bg-stone-900 text-[#faf8f4] rounded-xl hover:bg-stone-800 disabled:opacity-50"
              >
                {saving ? '保存中...' : '保存'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
