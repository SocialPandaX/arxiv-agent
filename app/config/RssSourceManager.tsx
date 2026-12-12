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

  async function loadSources() {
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
      aiTemperature: src.aiTemperature !== null && src.aiTemperature !== undefined ? String(src.aiTemperature) : '',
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

    const endpoint = editingId ? `/api/rss-sources/${encodeURIComponent(editingId)}` : '/api/rss-sources'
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
    loadSources()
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
    loadSources()
  }

  async function handleDelete(src: RssSourceItem) {
    if (!confirm(`确定删除 RSS 源「${src.name}」吗？其关联的期号与资讯记录会一并删除。`)) return
    await fetch(`/api/rss-sources/${encodeURIComponent(src.id)}`, { method: 'DELETE' })
    loadSources()
  }

  if (loading) return <div className="text-sm text-slate-500">加载 RSS 源中...</div>

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">RSS 资讯源</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            支持「汇总型晚报（拆成多条独立事件）」与「普通单条文章」，源级模型参数留空则继承全局 RSS 默认值
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 text-sm shrink-0"
        >
          + 新建 RSS 源
        </button>
      </div>

      {sources.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          暂无 RSS 源，点击右上角添加
        </div>
      ) : (
        <div className="space-y-3">
          {sources.map((src) => (
            <div
              key={src.id}
              className={`bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                !src.enabled ? 'opacity-55' : ''
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-medium text-slate-900">{src.name}</h3>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {src.mode === 'article' ? '单条文章' : '汇总晚报'}
                  </span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded ${
                      src.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {src.enabled ? '启用' : '禁用'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-mono truncate">{src.url}</p>
                <div className="flex flex-wrap gap-3 text-xs text-slate-400">
                  <span>上限 {src.maxItems} 篇</span>
                  <span>{src.filterRecentOnly ? '仅抓近 28 小时' : '不限时间'}</span>
                  {(src.textProvider || src.textModel) && (
                    <span className="font-mono">
                      模型：{src.textProvider || '继承'}:{src.textModel || '继承'}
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
              <div className="flex items-center gap-2 shrink-0 text-sm">
                <button
                  type="button"
                  onClick={() => handleToggle(src)}
                  className="text-slate-500 hover:text-slate-800 px-2"
                >
                  {src.enabled ? '禁用' : '启用'}
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(src)}
                  className="text-blue-600 hover:text-blue-800 px-2"
                >
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(src)}
                  className="text-rose-600 hover:text-rose-800 px-2"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-xl shadow-xl p-6 w-full max-w-2xl space-y-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-semibold text-slate-900">
              {editingId ? '编辑 RSS 源' : '新建 RSS 源'}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">源名称</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="AI晚报"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">解析模式</label>
                <select
                  value={form.mode}
                  onChange={(e) =>
                    setForm({ ...form, mode: e.target.value === 'article' ? 'article' : 'digest' })
                  }
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="digest">汇总型晚报（拆成多条独立事件）</option>
                  <option value="article">普通单条文章（每篇提炼 1 条）</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">RSS / Atom 地址</label>
              <input
                type="url"
                required
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://daily.juya.uk/rss.xml"
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">单次最大抓取篇数</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={form.maxItems}
                  onChange={(e) => setForm({ ...form, maxItems: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 mt-4">
                <input
                  type="checkbox"
                  checked={form.filterRecentOnly}
                  onChange={(e) => setForm({ ...form, filterRecentOnly: e.target.checked })}
                />
                仅取近 28 小时内条目
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 mt-4">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                />
                启用此源
              </label>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-3">
              <p className="text-xs font-semibold text-slate-700">源级模型覆盖（全部留空则继承全局）</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">供应商</label>
                  <select
                    value={form.textProvider}
                    onChange={(e) => setForm({ ...form, textProvider: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">继承全局 RSS 供应商</option>
                    <option value="cloudflare">Cloudflare Workers AI (REST)</option>
                    <option value="moss">MOSS</option>
                    <option value="openai-compatible">OpenAI 兼容接口</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">模型名</label>
                  <input
                    type="text"
                    value={form.textModel}
                    onChange={(e) => setForm({ ...form, textModel: e.target.value })}
                    placeholder="@cf/google/gemma-4-26b-a4b-it"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Base URL 覆盖</label>
                  <input
                    type="text"
                    value={form.textBaseUrl}
                    onChange={(e) => setForm({ ...form, textBaseUrl: e.target.value })}
                    placeholder="留空继承供应商默认地址"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">API Key / Token 覆盖</label>
                  <input
                    type="password"
                    value={form.textApiKey}
                    onChange={(e) => setForm({ ...form, textApiKey: e.target.value, clearApiKey: false })}
                    placeholder="脱敏保持不变；留空继承全局"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">上下文窗口</label>
                  <input
                    type="number"
                    value={form.aiContextWindow}
                    onChange={(e) => setForm({ ...form, aiContextWindow: e.target.value })}
                    placeholder="262144"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">输出 token 预算</label>
                  <input
                    type="number"
                    value={form.aiMaxTokens}
                    onChange={(e) => setForm({ ...form, aiMaxTokens: e.target.value })}
                    placeholder="16000"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">温度</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={2}
                    value={form.aiTemperature}
                    onChange={(e) => setForm({ ...form, aiTemperature: e.target.value })}
                    placeholder="0.3"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">扩展参数 JSON（可选）</label>
                <input
                  type="text"
                  value={form.textParams}
                  onChange={(e) => setForm({ ...form, textParams: e.target.value })}
                  placeholder='{"top_p":0.9}'
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  自定义系统提示词（可选，覆盖默认拆解提示词）
                </label>
                <textarea
                  rows={3}
                  value={form.systemPrompt}
                  onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  用户提示词模板（可选，支持 {'{{title}}'} / {'{{description}}'} / {'{{content}}'}）
                </label>
                <input
                  type="text"
                  value={form.userPromptTemplate}
                  onChange={(e) => setForm({ ...form, userPromptTemplate: e.target.value })}
                  placeholder="日期: {{title}}\n内容: {{content}}"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            {error && <p className="text-xs text-rose-600">{error}</p>}

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false)
                  setEditingId(null)
                }}
                className="flex-1 px-4 py-2 text-sm border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-4 py-2 text-sm bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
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
