'use client'

import { useState } from 'react'
import { ExternalLink, Mail, Search, Trash2 } from 'lucide-react'
import {
  formatCnDate,
  ImportanceBadge,
  ImportanceOverrideButton,
  InfoTip,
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
    if (!confirm('确定删除这条资讯？')) return
    const res = await fetch(`/api/news/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok) return
    setItems((prev) => prev.filter((item) => item.id !== id))
    setEntries((prev) =>
      prev.map((e) => ({ ...e, items: e.items.filter((item) => item.id !== id) }))
    )
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-gray-200 p-0.5 bg-gray-50">
            <button
              type="button"
              onClick={() => switchMode('items')}
              className={`px-3 py-1 text-xs font-medium rounded-md ${
                mode === 'items' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600'
              }`}
            >
              独立事件
            </button>
            <button
              type="button"
              onClick={() => switchMode('entries')}
              className={`px-3 py-1 text-xs font-medium rounded-md ${
                mode === 'entries' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600'
              }`}
            >
              按期号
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
                  className={`px-2.5 py-1 text-xs rounded-full border ${
                    importance === val
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {label}
                </button>
              ))}
              <span className="w-px h-4 bg-gray-200 mx-1" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  const next = !onlyUnread
                  setOnlyUnread(next)
                  fetchData({ onlyUnread: next })
                }}
                className={`px-2.5 py-1 text-xs rounded-full border ${
                  onlyUnread
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                未读
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !onlyStarred
                  setOnlyStarred(next)
                  fetchData({ onlyStarred: next })
                }}
                className={`px-2.5 py-1 text-xs rounded-full border ${
                  onlyStarred
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                收藏
              </button>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            fetchData()
          }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2"
        >
          <div className="relative lg:col-span-2">
            <Search size={14} className="absolute left-3 top-2.5 text-gray-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索标题或摘要..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-500"
            />
          </div>

          <select
            value={sourceId}
            onChange={(e) => {
              setSourceId(e.target.value)
              fetchData({ sourceId: e.target.value })
            }}
            className="px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg bg-white"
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
              className="px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg bg-white"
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
            className="px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg bg-white"
            title="起始日期"
          />

          <div className="flex gap-1.5">
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value)
                fetchData({ to: e.target.value })
              }}
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg bg-white"
              title="结束日期"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs bg-slate-900 text-white rounded-lg hover:bg-slate-800 shrink-0"
            >
              查询
            </button>
          </div>
        </form>
      </div>

      {loading ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-sm text-gray-500">
          查询中...
        </div>
      ) : mode === 'items' ? (
        <div className="space-y-3">
          {items.length === 0 && (
            <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-sm text-gray-400">
              暂无匹配资讯
            </div>
          )}
          {items.map((item) => {
            const isMajor =
              resolveUiImportance(item.aiImportance, item.importanceOverride) === 'major'
            const tipParts = [
              !isMajor && item.importanceReason ? `分级依据：${item.importanceReason}` : '',
              item.overrideNote ? `人工备注：${item.overrideNote}` : '',
            ].filter(Boolean)

            return (
              <article
                key={item.id}
                className={`rounded-xl border p-5 shadow-xs transition-opacity ${
                  isMajor ? 'bg-rose-50/40 border-rose-200' : 'bg-white border-gray-200'
                } ${item.isRead ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                        {item.category}
                      </span>
                      <ImportanceBadge
                        aiImportance={item.aiImportance}
                        importanceOverride={item.importanceOverride}
                        rule={item.importanceRule}
                      />
                      {item.alertedAt && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <Mail size={10} />
                          已告警
                        </span>
                      )}
                      {item.suppressedReason && (
                        <span
                          title={item.suppressedReason}
                          className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200"
                        >
                          72h 去重
                        </span>
                      )}
                      {item.entry?.truncated && (
                        <span
                          title="原 RSS 期号超出输入预算，已按上下文边界截断"
                          className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800"
                        >
                          已截断
                        </span>
                      )}
                      {tipParts.length > 0 && <InfoTip label="依据" text={tipParts.join('\n')} />}
                    </div>

                    <h3 className="font-semibold text-gray-900 leading-snug">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-blue-700 inline-flex items-center gap-1.5"
                      >
                        <span>{item.title}</span>
                        <ExternalLink size={13} className="text-gray-400 shrink-0" />
                      </a>
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400">
                      <span className="text-gray-500 font-medium">{item.source.name}</span>
                      <span className="tabular-nums">{formatCnDate(item.publishedAt)}</span>
                    </div>

                    <p className="text-sm text-gray-600 leading-relaxed">{item.summary}</p>

                    {isMajor && item.importanceReason && (
                      <p className="text-xs text-rose-900/80">{item.importanceReason}</p>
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
                      className="p-1.5 text-gray-400 hover:text-rose-600 rounded-md"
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
            <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-sm text-gray-400">
              暂无期号归档
            </div>
          )}
          {entries.map((entry) => (
            <details
              key={entry.id}
              open
              className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden"
            >
              <summary className="px-5 py-4 cursor-pointer flex items-center justify-between gap-4 hover:bg-gray-50">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                    <span className="font-medium text-gray-800">{entry.source.name}</span>
                    <span className="tabular-nums">{formatCnDate(entry.publishedAt)}</span>
                    <span>{entry.items.length} 条</span>
                    {entry.truncated && <span className="text-amber-700">已截断</span>}
                    {entry.modelUsed && (
                      <span className="font-mono text-[11px] text-gray-400">{entry.modelUsed}</span>
                    )}
                  </div>
                  <h3 className="font-semibold text-gray-900 truncate">{entry.title}</h3>
                </div>
                <a
                  href={entry.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-xs text-blue-600 hover:underline shrink-0 inline-flex items-center gap-1"
                >
                  原文
                  <ExternalLink size={12} />
                </a>
              </summary>
              <div className="border-t border-gray-100 divide-y divide-gray-100">
                {entry.items.length === 0 && (
                  <p className="px-5 py-4 text-xs text-gray-400">无有效事件</p>
                )}
                {entry.items.map((item) => (
                  <div
                    key={item.id}
                    className={`px-5 py-3.5 flex items-start justify-between gap-4 ${
                      item.isRead ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 text-[11px] rounded-full bg-slate-100 text-slate-600">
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
                        className="block text-sm font-medium text-gray-900 hover:text-blue-700"
                      >
                        {item.title}
                      </a>
                      <p className="text-xs text-gray-600 leading-relaxed">{item.summary}</p>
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
