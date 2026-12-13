'use client'

import { useState } from 'react'
import { ExternalLink, Mail, Search, Trash2 } from 'lucide-react'
import {
  formatCnDate,
  ImportanceBadge,
  ImportanceOverrideButton,
  ReadStarButtons,
  resolveUiImportance,
  type UiImportance,
} from '@/app/components/ItemControls'

interface NewsItemRow {
  id: string
  title: string
  category: string
  summary: string
  url: string
  publishedAt: string
  aiImportance: string
  importanceOverride: string | null
  importanceRule: string | null
  importanceReason: string | null
  overrideNote: string | null
  suppressedReason: string | null
  isRead: boolean
  isStarred: boolean
  alertedAt: string | null
  source: { id: string; name: string }
  entry?: { id: string; title: string; link: string; truncated: boolean }
}

interface RssEntryRow {
  id: string
  title: string
  link: string
  publishedAt: string
  truncated: boolean
  modelUsed: string | null
  source: { id: string; name: string; mode: string }
  items: Array<Omit<NewsItemRow, 'source' | 'entry'>>
}

export default function NewsClient({
  initialItems,
  sources,
  categories,
}: {
  initialItems: NewsItemRow[]
  sources: Array<{ id: string; name: string; mode: string }>
  categories: string[]
}) {
  const [mode, setMode] = useState<'items' | 'entries'>('items')
  const [items, setItems] = useState<NewsItemRow[]>(initialItems)
  const [entries, setEntries] = useState<RssEntryRow[]>([])
  const [loading, setLoading] = useState(false)

  const [q, setQ] = useState('')
  const [importance, setImportance] = useState('')
  const [sourceId, setSourceId] = useState('')
  const [category, setCategory] = useState('')
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [onlyStarred, setOnlyStarred] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  async function fetchData(overrides?: {
    mode?: 'items' | 'entries'
    q?: string
    importance?: string
    sourceId?: string
    category?: string
    onlyUnread?: boolean
    onlyStarred?: boolean
    from?: string
    to?: string
  }) {
    const next = {
      mode: overrides?.mode ?? mode,
      q: overrides?.q ?? q,
      importance: overrides?.importance ?? importance,
      sourceId: overrides?.sourceId ?? sourceId,
      category: overrides?.category ?? category,
      onlyUnread: overrides?.onlyUnread ?? onlyUnread,
      onlyStarred: overrides?.onlyStarred ?? onlyStarred,
      from: overrides?.from ?? from,
      to: overrides?.to ?? to,
    }
    const params = new URLSearchParams()
    params.set('mode', next.mode)
    if (next.q.trim()) params.set('q', next.q.trim())
    if (next.importance) params.set('importance', next.importance)
    if (next.sourceId) params.set('sourceId', next.sourceId)
    if (next.category) params.set('category', next.category)
    if (next.onlyUnread) params.set('read', 'false')
    if (next.onlyStarred) params.set('starred', 'true')
    if (next.from) params.set('from', next.from)
    if (next.to) params.set('to', next.to)

    setLoading(true)
    try {
      const res = await fetch(`/api/news?${params.toString()}`)
      if (!res.ok) return
      const data = await res.json()
      if (next.mode === 'entries') setEntries(data.entries || [])
      else setItems(data.items || [])
    } finally {
      setLoading(false)
    }
  }

  function switchMode(nextMode: 'items' | 'entries') {
    setMode(nextMode)
    fetchData({ mode: nextMode })
  }

  async function patchNewsItem(
    id: string,
    body: {
      isRead?: boolean
      isStarred?: boolean
      importanceOverride?: UiImportance | null
      overrideNote?: string
    }
  ) {
    const res = await fetch(`/api/news/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) return
    const apply = <
      T extends {
        id: string
        isRead: boolean
        isStarred: boolean
        importanceOverride: string | null
        overrideNote: string | null
      },
    >(
      row: T
    ): T =>
      row.id === id
        ? {
            ...row,
            ...(body.isRead !== undefined ? { isRead: body.isRead } : {}),
            ...(body.isStarred !== undefined ? { isStarred: body.isStarred } : {}),
            ...(body.importanceOverride !== undefined
              ? {
                  importanceOverride: body.importanceOverride,
                  overrideNote: body.importanceOverride ? body.overrideNote || null : null,
                }
              : {}),
          }
        : row
    setItems((prev) => prev.map(apply))
    setEntries((prev) => prev.map((e) => ({ ...e, items: e.items.map(apply) })))
  }

  async function deleteNewsItem(id: string) {
    if (!confirm('确定删除这条资讯记录吗？')) return
    const res = await fetch(`/api/news/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok) return
    setItems((prev) => prev.filter((item) => item.id !== id))
    setEntries((prev) =>
      prev.map((e) => ({ ...e, items: e.items.filter((item) => item.id !== id) }))
    )
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-stone-200/90 rounded-2xl p-4 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-stone-200 p-1 bg-[#faf8f4]">
            <button
              type="button"
              onClick={() => switchMode('items')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                mode === 'items'
                  ? 'bg-stone-900 text-[#faf8f4] shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              独立事件
            </button>
            <button
              type="button"
              onClick={() => switchMode('entries')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                mode === 'entries'
                  ? 'bg-stone-900 text-[#faf8f4] shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              按期号回看
            </button>
          </div>

          {mode === 'items' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['', '全部'],
                  ['major', '重大'],
                  ['notable', '关注'],
                  ['normal', '常规'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setImportance(val)
                    fetchData({ importance: val })
                  }}
                  className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                    importance === val
                      ? 'bg-stone-900 text-[#faf8f4] border-stone-900'
                      : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  {label}
                </button>
              ))}
              <span className="w-px h-4 bg-stone-200 mx-1" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  const next = !onlyUnread
                  setOnlyUnread(next)
                  fetchData({ onlyUnread: next })
                }}
                className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                  onlyUnread
                    ? 'bg-emerald-800 text-white border-emerald-800'
                    : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                }`}
              >
                仅未读
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !onlyStarred
                  setOnlyStarred(next)
                  fetchData({ onlyStarred: next })
                }}
                className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                  onlyStarred
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                }`}
              >
                已收藏
              </button>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            fetchData()
          }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5"
        >
          <div className="relative lg:col-span-2">
            <Search size={14} className="absolute left-3 top-2.5 text-stone-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索标题、摘要或判定依据..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-stone-200 rounded-xl bg-[#faf8f4]/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-800"
            />
          </div>

          <select
            value={sourceId}
            onChange={(e) => {
              setSourceId(e.target.value)
              fetchData({ sourceId: e.target.value })
            }}
            className="px-3 py-2 text-xs border border-stone-200 rounded-xl bg-white"
          >
            <option value="">全部来源</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {mode === 'items' && (
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                fetchData({ category: e.target.value })
              }}
              className="px-3 py-2 text-xs border border-stone-200 rounded-xl bg-white"
            >
              <option value="">全部分类</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value)
              fetchData({ from: e.target.value })
            }}
            className="px-3 py-2 text-xs border border-stone-200 rounded-xl bg-white"
            title="起始日期"
          />

          <div className="flex gap-2">
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value)
                fetchData({ to: e.target.value })
              }}
              className="flex-1 min-w-0 px-3 py-2 text-xs border border-stone-200 rounded-xl bg-white"
              title="结束日期"
            />
            <button
              type="submit"
              className="px-3.5 py-2 text-xs font-medium bg-stone-900 text-[#faf8f4] rounded-xl hover:bg-stone-800 shrink-0"
            >
              查询
            </button>
          </div>
        </form>
      </div>

      {loading ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-12 text-center text-sm text-stone-500">
          查询中...
        </div>
      ) : mode === 'items' ? (
        <div className="space-y-3.5">
          {items.length === 0 && (
            <div className="bg-white border border-stone-200 rounded-2xl p-12 text-center text-sm text-stone-400">
              暂无符合条件的资讯事件
            </div>
          )}
          {items.map((item) => {
            const isMajor = resolveUiImportance(item.aiImportance, item.importanceOverride) === 'major'
            return (
              <article
                key={item.id}
                className={`bg-white border border-stone-200/90 rounded-2xl p-5 shadow-xs transition-opacity ${
                  isMajor ? 'border-l-4 border-l-red-700' : ''
                } ${item.isRead ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 font-medium">
                        {item.category}
                      </span>
                      <ImportanceBadge
                        aiImportance={item.aiImportance}
                        importanceOverride={item.importanceOverride}
                        rule={item.importanceRule}
                      />
                      {item.alertedAt && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <Mail size={10} />
                          已告警
                        </span>
                      )}
                      {item.suppressedReason && (
                        <span
                          title={item.suppressedReason}
                          className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200"
                        >
                          72h 去重未重推
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-semibold text-stone-950 leading-snug">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-stone-600 inline-flex items-center gap-1.5 transition-colors"
                      >
                        <span>{item.title}</span>
                        <ExternalLink size={13} className="text-stone-400 shrink-0" />
                      </a>
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
                      <span className="text-stone-500 font-medium">{item.source.name}</span>
                      <span className="tabular-nums">{formatCnDate(item.publishedAt)}</span>
                      {item.entry?.truncated && (
                        <span className="text-amber-700">原期号超出上下文预算已截断</span>
                      )}
                    </div>

                    <p className="text-sm text-stone-600 leading-relaxed">{item.summary}</p>

                    {item.importanceReason && (
                      <p className="text-xs text-stone-600 bg-[#faf8f4] border border-stone-200/70 px-3 py-2 rounded-lg">
                        <span className="font-medium text-stone-800">判定依据：</span>
                        {item.importanceReason}
                      </p>
                    )}
                    {item.overrideNote && (
                      <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200/80 px-3 py-2 rounded-lg">
                        <span className="font-medium">人工纠偏备注：</span>
                        {item.overrideNote}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
                    <ImportanceOverrideButton
                      aiImportance={item.aiImportance}
                      importanceOverride={item.importanceOverride}
                      overrideNote={item.overrideNote}
                      onSave={(override, note) =>
                        patchNewsItem(item.id, { importanceOverride: override, overrideNote: note })
                      }
                    />
                    <ReadStarButtons
                      isRead={item.isRead}
                      isStarred={item.isStarred}
                      onToggleRead={() => patchNewsItem(item.id, { isRead: !item.isRead })}
                      onToggleStar={() => patchNewsItem(item.id, { isStarred: !item.isStarred })}
                    />
                    <button
                      type="button"
                      onClick={() => deleteNewsItem(item.id)}
                      title="删除"
                      className="p-1.5 text-stone-400 hover:text-red-700 rounded-lg transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {entries.length === 0 && (
            <div className="bg-white border border-stone-200 rounded-2xl p-12 text-center text-sm text-stone-400">
              暂无 RSS 期号归档
            </div>
          )}
          {entries.map((entry) => (
            <details
              key={entry.id}
              open
              className="bg-white border border-stone-200/90 rounded-2xl shadow-xs overflow-hidden"
            >
              <summary className="px-5 py-4 cursor-pointer flex items-center justify-between gap-4 hover:bg-stone-50/70 transition-colors">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
                    <span className="font-medium text-stone-800">{entry.source.name}</span>
                    <span className="tabular-nums">{formatCnDate(entry.publishedAt)}</span>
                    <span>共 {entry.items.length} 条事件</span>
                    {entry.truncated && <span className="text-amber-700">已截断</span>}
                    {entry.modelUsed && (
                      <span className="font-mono text-[11px] text-stone-400">{entry.modelUsed}</span>
                    )}
                  </div>
                  <h3 className="font-editorial font-semibold text-stone-950 truncate">
                    {entry.title}
                  </h3>
                </div>
                <a
                  href={entry.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-xs text-stone-600 hover:text-stone-950 shrink-0 inline-flex items-center gap-1"
                >
                  原链接
                  <ExternalLink size={12} />
                </a>
              </summary>
              <div className="border-t border-stone-100 divide-y divide-stone-100">
                {entry.items.length === 0 && (
                  <p className="px-5 py-4 text-xs text-stone-400">该期未拆解出有效事件</p>
                )}
                {entry.items.map((item) => (
                  <div
                    key={item.id}
                    className={`px-5 py-4 flex items-start justify-between gap-4 ${
                      item.isRead ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 text-[11px] rounded-md bg-stone-100 text-stone-600">
                          {item.category}
                        </span>
                        <ImportanceBadge
                          aiImportance={item.aiImportance}
                          importanceOverride={item.importanceOverride}
                          rule={item.importanceRule}
                        />
                      </div>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-sm font-medium text-stone-900 hover:text-stone-600"
                      >
                        {item.title}
                      </a>
                      <p className="text-xs text-stone-600 leading-relaxed">{item.summary}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ImportanceOverrideButton
                        aiImportance={item.aiImportance}
                        importanceOverride={item.importanceOverride}
                        overrideNote={item.overrideNote}
                        onSave={(override, note) =>
                          patchNewsItem(item.id, { importanceOverride: override, overrideNote: note })
                        }
                      />
                      <ReadStarButtons
                        isRead={item.isRead}
                        isStarred={item.isStarred}
                        onToggleRead={() => patchNewsItem(item.id, { isRead: !item.isRead })}
                        onToggleStar={() => patchNewsItem(item.id, { isStarred: !item.isStarred })}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  )
}
