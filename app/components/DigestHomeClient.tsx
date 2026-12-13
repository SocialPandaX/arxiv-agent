'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  CalendarRange,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Mail,
  Sparkles,
  Trash2,
} from 'lucide-react'
import type { DigestSnapshot } from '@/types'
import {
  cleanLegacyDisplayText,
  formatCnDate,
  formatCnDateTime,
  ImportanceBadge,
  ImportanceOverrideButton,
  InfoTip,
  ReadStarButtons,
  resolveUiImportance,
  type UiImportance,
} from './ItemControls'

export interface SerializedDigestSummary {
  id: string
  type: string
  title: string
  periodStart: string
  periodEnd: string
  emailSent: boolean
  hadImage: boolean
  createdAt: string
  counts: DigestSnapshot['counts']
}

export interface SerializedLinkedItem {
  kind: 'news' | 'paper'
  id: string
  arxivId?: string
  title: string
  summary: string
  sourceLabel: string
  category?: string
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
}

export interface SerializedDigestDetail {
  id: string
  type: string
  title: string
  periodStart: string
  periodEnd: string
  overview: string
  emailSent: boolean
  emailSentAt: string | null
  hadImage: boolean
  createdAt: string
  snapshot: DigestSnapshot
  linkedItems: SerializedLinkedItem[]
}

const TYPE_META: Record<string, { label: string; style: string }> = {
  daily: { label: '日报', style: 'bg-slate-100 text-slate-700 border-slate-200' },
  weekly: { label: '周报', style: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  custom: { label: '补课', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
}

export default function DigestHomeClient({
  initialSummaries,
  initialDetail,
  stats,
}: {
  initialSummaries: SerializedDigestSummary[]
  initialDetail: SerializedDigestDetail | null
  stats: { unreadTotal: number; unreadMajor: number; failingJobs: number }
}) {
  const [summaries, setSummaries] = useState(initialSummaries)
  const [detail, setDetail] = useState<SerializedDigestDetail | null>(initialDetail)
  const [filterType, setFilterType] = useState<'all' | 'daily' | 'weekly' | 'custom'>('all')
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [showNormal, setShowNormal] = useState(false)
  const [markingAll, setMarkingAll] = useState(false)
  const [showCatchup, setShowCatchup] = useState(false)
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [generating, setGenerating] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const latestDaily = summaries.find((s) => s.type === 'daily')
  const latestWeekly = summaries.find((s) => s.type === 'weekly')
  const visibleSummaries =
    filterType === 'all' ? summaries : summaries.filter((s) => s.type === filterType)

  async function selectDigest(id: string) {
    if (detail?.id === id) return
    setLoadingId(id)
    setShowNormal(false)
    try {
      const res = await fetch(`/api/digests/${encodeURIComponent(id)}`)
      if (!res.ok) throw new Error('加载简报失败')
      const data = await res.json()
      const d = data.digest
      const linkedItems: SerializedLinkedItem[] = [
        ...(data.newsItems || []).map((n: Record<string, unknown>) => ({
          kind: 'news' as const,
          id: String(n.id),
          title: String(n.title),
          summary: String(n.summary),
          sourceLabel: ((n.source as { name?: string } | null)?.name) || 'RSS',
          category: typeof n.category === 'string' ? n.category : '其他新闻',
          url: String(n.url),
          publishedAt: String(n.publishedAt),
          aiImportance: String(n.aiImportance || 'normal'),
          importanceOverride: (n.importanceOverride as string | null) ?? null,
          importanceRule: (n.importanceRule as string | null) ?? null,
          importanceReason: (n.importanceReason as string | null) ?? null,
          overrideNote: (n.overrideNote as string | null) ?? null,
          suppressedReason: (n.suppressedReason as string | null) ?? null,
          isRead: Boolean(n.isRead),
          isStarred: Boolean(n.isStarred),
        })),
        ...(data.papers || []).map((p: Record<string, unknown>) => {
          const primaryCategory = p.categories
            ? String(p.categories).split(',')[0].trim()
            : ''
          const shortAuthors = String(p.authors || '').split(',').slice(0, 3).join(', ')
          return {
            kind: 'paper' as const,
            id: String(p.id),
            arxivId: String(p.arxivId),
            title: String(p.title),
            summary: String(p.summaryZh || String(p.summary || '').slice(0, 260)),
            sourceLabel: `${shortAuthors}${primaryCategory ? ` (${primaryCategory})` : ''}`,
            url: `https://arxiv.org/abs/${String(p.arxivId)}`,
            publishedAt: String(p.publishedAt),
            aiImportance: String(p.aiImportance || 'normal'),
            importanceOverride: (p.importanceOverride as string | null) ?? null,
            importanceRule: (p.importanceRule as string | null) ?? null,
            importanceReason: (p.importanceReason as string | null) ?? null,
            overrideNote: (p.overrideNote as string | null) ?? null,
            suppressedReason: null,
            isRead: Boolean(p.isRead),
            isStarred: Boolean(p.isStarred),
          }
        }),
      ]
      setDetail({
        id: d.id,
        type: d.type,
        title: d.title,
        periodStart: d.periodStart,
        periodEnd: d.periodEnd,
        overview: d.overview,
        emailSent: d.emailSent,
        emailSentAt: d.emailSentAt,
        hadImage: d.hadImage,
        createdAt: d.createdAt,
        snapshot: d.contentJson as DigestSnapshot,
        linkedItems,
      })
      window.history.replaceState(null, '', `/?digest=${encodeURIComponent(id)}`)
    } catch {
      setNotice('加载简报失败')
    } finally {
      setLoadingId(null)
    }
  }

  async function generateCatchup(payload: { days?: number; startDate?: string; endDate?: string }) {
    setGenerating(true)
    setNotice(null)
    try {
      const res = await fetch('/api/digests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        setNotice(data.error || '生成失败')
        return
      }
      const created = data.digest
      const summary: SerializedDigestSummary = {
        id: created.id,
        type: created.type,
        title: created.title,
        periodStart: created.periodStart,
        periodEnd: created.periodEnd,
        emailSent: created.emailSent,
        hadImage: created.hadImage,
        createdAt: created.createdAt,
        counts: (created.contentJson as DigestSnapshot).counts,
      }
      setSummaries((prev) => [summary, ...prev])
      setShowCatchup(false)
      await selectDigest(created.id)
      setNotice('已生成补课简报')
    } catch {
      setNotice('生成失败')
    } finally {
      setGenerating(false)
    }
  }

  async function handleDeleteDigest(id: string) {
    if (!confirm('确定删除这份简报记录？底层资讯与论文不会被删除。')) return
    const res = await fetch(`/api/digests/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok) {
      setNotice('删除失败')
      return
    }
    const next = summaries.filter((s) => s.id !== id)
    setSummaries(next)
    if (detail?.id === id) {
      if (next[0]) await selectDigest(next[0].id)
      else setDetail(null)
    }
  }

  async function handleMarkDigestRead() {
    if (!detail) return
    setMarkingAll(true)
    try {
      const res = await fetch(`/api/digests/${encodeURIComponent(detail.id)}/read`, {
        method: 'POST',
      })
      if (res.ok) {
        setDetail((prev) =>
          prev
            ? { ...prev, linkedItems: prev.linkedItems.map((item) => ({ ...item, isRead: true })) }
            : prev
        )
        setNotice('本期已全部标为已读')
      }
    } finally {
      setMarkingAll(false)
    }
  }

  async function patchItem(
    item: SerializedLinkedItem,
    body: {
      isRead?: boolean
      isStarred?: boolean
      importanceOverride?: UiImportance | null
      overrideNote?: string
    }
  ) {
    const endpoint =
      item.kind === 'news'
        ? `/api/news/${encodeURIComponent(item.id)}`
        : `/api/papers/${encodeURIComponent(item.arxivId || item.id)}`
    const res = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) return
    setDetail((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        linkedItems: prev.linkedItems.map((row) =>
          row.kind === item.kind && row.id === item.id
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
        ),
      }
    })
  }

  const liveMajor =
    detail?.linkedItems.filter(
      (i) => resolveUiImportance(i.aiImportance, i.importanceOverride) === 'major'
    ) || []
  const liveNotable =
    detail?.linkedItems.filter(
      (i) => resolveUiImportance(i.aiImportance, i.importanceOverride) === 'notable'
    ) || []
  const liveNormal =
    detail?.linkedItems.filter(
      (i) => resolveUiImportance(i.aiImportance, i.importanceOverride) === 'normal'
    ) || []

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-gray-900">综合简报</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-gray-200 text-gray-600">
              <span>未读</span>
              <strong className="text-gray-900 font-semibold tabular-nums">
                {stats.unreadTotal}
              </strong>
            </span>
            {stats.unreadMajor > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700">
                <span>未读重大</span>
                <strong className="font-semibold tabular-nums">{stats.unreadMajor}</strong>
              </span>
            )}
            {stats.failingJobs > 0 && (
              <Link
                href="/tasks"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 transition-colors"
              >
                <AlertTriangle size={12} />
                <span>{stats.failingJobs} 项异常</span>
              </Link>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {latestDaily && (
            <button
              type="button"
              onClick={() => selectDigest(latestDaily.id)}
              className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                detail?.id === latestDaily.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100'
              }`}
            >
              最新日报
            </button>
          )}
          {latestWeekly && (
            <button
              type="button"
              onClick={() => selectDigest(latestWeekly.id)}
              className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                detail?.id === latestWeekly.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100'
              }`}
            >
              最新周报
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCatchup((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors"
          >
            <Sparkles size={14} />
            总结近 N 天
          </button>
        </div>
      </header>

      {showCatchup && (
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarRange size={15} className="text-gray-400 mr-0.5" />
            {[3, 5, 7, 14].map((d) => (
              <button
                key={d}
                type="button"
                disabled={generating}
                onClick={() => generateCatchup({ days: d })}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 text-gray-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors disabled:opacity-50"
              >
                近 {d} 天
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-2.5 py-1.5 border border-gray-200 rounded-lg bg-white"
            />
            <span className="text-gray-400">至</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2.5 py-1.5 border border-gray-200 rounded-lg bg-white"
            />
            <button
              type="button"
              disabled={generating || !customStart}
              onClick={() =>
                generateCatchup({ startDate: customStart, endDate: customEnd || undefined })
              }
              className="px-3 py-1.5 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {generating ? '生成中...' : '生成区间简报'}
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="text-xs px-4 py-2 rounded-lg bg-slate-900 text-white flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-300 hover:text-white"
          >
            关闭
          </button>
        </div>
      )}

      {summaries.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center space-y-4">
          <p className="text-base font-medium text-gray-800">暂无简报</p>
          <div className="flex items-center justify-center gap-2.5">
            <Link
              href="/config"
              className="px-4 py-2 text-xs font-medium rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100"
            >
              前往配置
            </Link>
            <Link
              href="/tasks"
              className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800"
            >
              前往抓取
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
            <div className="p-2 border-b border-gray-100 bg-gray-50 grid grid-cols-4 gap-1">
              {(
                [
                  ['all', '全部'],
                  ['daily', '日报'],
                  ['weekly', '周报'],
                  ['custom', '补课'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterType(key)}
                  className={`py-1.5 text-xs rounded-md transition-colors ${
                    filterType === key
                      ? 'bg-slate-900 text-white font-medium'
                      : 'text-gray-600 hover:bg-gray-200/70'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="p-2 space-y-1 max-h-[72vh] overflow-y-auto">
              {visibleSummaries.length === 0 && (
                <p className="p-8 text-center text-xs text-gray-400">暂无记录</p>
              )}
              {visibleSummaries.map((item) => {
                const meta = TYPE_META[item.type] || TYPE_META.daily
                const majorCount = item.counts.newsMajor + item.counts.papersMajor
                const active = detail?.id === item.id
                return (
                  <div
                    key={item.id}
                    className={`px-3 py-3 rounded-lg cursor-pointer transition-colors flex items-start justify-between gap-2 ${
                      active
                        ? 'bg-slate-100 ring-1 ring-slate-300'
                        : 'hover:bg-gray-50'
                    }`}
                    onClick={() => selectDigest(item.id)}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {active && (
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-900 shrink-0" />
                        )}
                        <span
                          className={`px-1.5 py-0.5 text-[11px] font-medium rounded border ${meta.style}`}
                        >
                          {meta.label}
                        </span>
                        {majorCount > 0 && (
                          <span className="px-1.5 py-0.5 text-[11px] font-medium rounded bg-rose-50 text-rose-700 border border-rose-200">
                            重大 {majorCount}
                          </span>
                        )}
                        {item.emailSent && (
                          <span title="已发送邮件" className="text-emerald-600">
                            <Mail size={12} />
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {cleanLegacyDisplayText(item.title)}
                      </p>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500">
                        <span className="flex items-center gap-2">
                          <span>资讯 {item.counts.newsTotal}</span>
                          <span>论文 {item.counts.papersTotal}</span>
                        </span>
                        <span className="text-gray-400 tabular-nums">
                          {formatCnDateTime(item.createdAt)}
                        </span>
                      </div>
                    </div>
                    {item.type === 'custom' && (
                      <button
                        type="button"
                        title="删除补课简报"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDeleteDigest(item.id)
                        }}
                        className="p-1 text-gray-400 hover:text-rose-600 rounded"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </aside>

          <section className="lg:col-span-8 xl:col-span-9 space-y-5 min-w-0">
            {loadingId ? (
              <div className="bg-white border border-gray-200 rounded-xl p-12 text-center text-sm text-gray-500">
                加载中...
              </div>
            ) : detail ? (
              <>
                <article className="bg-white border border-gray-200 rounded-xl p-6 shadow-xs space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 text-xs font-medium rounded-full border ${
                            (TYPE_META[detail.type] || TYPE_META.daily).style
                          }`}
                        >
                          {(TYPE_META[detail.type] || TYPE_META.daily).label}
                        </span>
                        <span className="text-xs text-gray-500 tabular-nums">
                          {formatCnDate(detail.periodStart)} 至 {formatCnDate(detail.periodEnd)}
                        </span>
                        {detail.emailSent && (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <Mail size={11} />
                            已发邮件{detail.hadImage ? '（含配图）' : ''}
                          </span>
                        )}
                        {detail.snapshot.counts.suppressedMajorNews > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                            <span>已去重 {detail.snapshot.counts.suppressedMajorNews} 条</span>
                            <InfoTip text="与近 72 小时已告警新闻属于同一事件，保留网页记录但不重复发送提醒邮件。" />
                          </span>
                        )}
                      </div>
                      <h2 className="text-xl font-bold text-gray-900">
                        {cleanLegacyDisplayText(detail.title)}
                      </h2>
                    </div>

                    <button
                      type="button"
                      disabled={markingAll}
                      onClick={handleMarkDigestRead}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-100 disabled:opacity-50 shrink-0"
                    >
                      <CheckCheck size={14} />
                      {markingAll ? '处理中...' : '全部已读'}
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-400">本期总览</div>
                    <p className="text-sm leading-7 text-slate-700 whitespace-pre-line">
                      {detail.overview}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <MetricTile label="归档资讯" value={detail.snapshot.counts.newsTotal} />
                    <MetricTile label="归档论文" value={detail.snapshot.counts.papersTotal} />
                    <MetricTile label="重大动态" value={liveMajor.length} accent="major" />
                    <MetricTile label="值得关注" value={liveNotable.length} accent="notable" />
                  </div>
                </article>

                {liveMajor.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-baseline justify-between px-1">
                      <h3 className="text-sm font-semibold text-rose-800">重大动态</h3>
                      <span className="text-xs text-rose-700">{liveMajor.length} 条</span>
                    </div>
                    {liveMajor.map((item) => (
                      <DigestItemCard
                        key={`${item.kind}-${item.id}`}
                        item={item}
                        onPatch={patchItem}
                        highlightMajor
                      />
                    ))}
                  </div>
                )}

                {liveNotable.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-baseline justify-between px-1">
                      <h3 className="text-sm font-semibold text-gray-800">值得关注</h3>
                      <span className="text-xs text-gray-500">{liveNotable.length} 条</span>
                    </div>
                    {liveNotable.map((item) => (
                      <DigestItemCard
                        key={`${item.kind}-${item.id}`}
                        item={item}
                        onPatch={patchItem}
                      />
                    ))}
                  </div>
                )}

                {liveNormal.length > 0 && (
                  <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowNormal((v) => !v)}
                      className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-medium text-gray-700 hover:bg-gray-50"
                    >
                      <span>常规归档（{liveNormal.length}）</span>
                      {showNormal ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>
                    {showNormal && (
                      <div className="p-4 pt-2 space-y-3 border-t border-gray-100 bg-gray-50/50">
                        {liveNormal.map((item) => (
                          <DigestItemCard
                            key={`${item.kind}-${item.id}`}
                            item={item}
                            onPatch={patchItem}
                            compact
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(detail.snapshot.healthSummary || detail.snapshot.models) && (
                  <footer className="text-xs text-gray-500 px-1 pt-2 border-t border-gray-200/70 space-y-1">
                    {detail.snapshot.healthSummary && (
                      <p>{cleanLegacyDisplayText(detail.snapshot.healthSummary)}</p>
                    )}
                    {detail.snapshot.models && (
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-gray-400">
                        <span>总览模型：{detail.snapshot.models.summaryModel}</span>
                        <span>邮件配图：{detail.snapshot.models.imageModel}</span>
                      </div>
                    )}
                  </footer>
                )}
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  )
}

function MetricTile({
  label,
  value,
  accent,
}: {
  label: string
  value: number
  accent?: 'major' | 'notable'
}) {
  const numClass =
    accent === 'major' && value > 0
      ? 'text-rose-700'
      : accent === 'notable' && value > 0
        ? 'text-sky-700'
        : 'text-gray-900'
  return (
    <div className="rounded-lg border border-gray-200/80 bg-gray-50/70 px-3.5 py-2.5">
      <div className="text-[11px] text-gray-500">{label}</div>
      <div className={`text-lg font-semibold tabular-nums mt-0.5 ${numClass}`}>{value}</div>
    </div>
  )
}

function DigestItemCard({
  item,
  onPatch,
  compact = false,
  highlightMajor = false,
}: {
  item: SerializedLinkedItem
  onPatch: (
    item: SerializedLinkedItem,
    body: {
      isRead?: boolean
      isStarred?: boolean
      importanceOverride?: UiImportance | null
      overrideNote?: string
    }
  ) => Promise<void>
  compact?: boolean
  highlightMajor?: boolean
}) {
  const tipParts = [
    !highlightMajor && item.importanceReason ? `分级依据：${item.importanceReason}` : '',
    item.overrideNote ? `人工备注：${item.overrideNote}` : '',
  ].filter(Boolean)

  return (
    <div
      className={`rounded-xl border transition-opacity ${
        highlightMajor
          ? 'bg-rose-50/40 border-rose-200 shadow-xs'
          : 'bg-white border-gray-200'
      } ${compact ? 'p-4' : 'p-5 shadow-xs'} ${item.isRead ? 'opacity-60' : ''}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-2 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2 py-0.5 text-[11px] font-medium rounded-full ${
                item.kind === 'paper'
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {item.kind === 'paper' ? '论文' : item.category || '资讯'}
            </span>
            <ImportanceBadge
              aiImportance={item.aiImportance}
              importanceOverride={item.importanceOverride}
              rule={item.importanceRule}
            />
            {item.suppressedReason && (
              <span
                className="px-2 py-0.5 text-[11px] rounded-full bg-amber-50 text-amber-800 border border-amber-200"
                title={item.suppressedReason}
              >
                72h 去重
              </span>
            )}
            {tipParts.length > 0 && <InfoTip label="依据" text={tipParts.join('\n')} />}
          </div>

          <h4 className="font-semibold text-gray-900 leading-snug">
            {item.kind === 'paper' && item.arxivId ? (
              <Link
                href={`/paper/${item.arxivId}`}
                className="hover:text-blue-700 transition-colors"
              >
                {item.title}
              </Link>
            ) : (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-blue-700 inline-flex items-center gap-1.5 transition-colors"
              >
                <span>{item.title}</span>
                <ExternalLink size={13} className="shrink-0 text-gray-400" />
              </a>
            )}
          </h4>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400">
            <span className="text-gray-500">{cleanLegacyDisplayText(item.sourceLabel)}</span>
            <span className="tabular-nums">{formatCnDate(item.publishedAt)}</span>
          </div>

          <p className="text-sm text-gray-600 leading-relaxed">{item.summary}</p>

          {highlightMajor && item.importanceReason && (
            <p className="text-xs text-rose-900/80">{item.importanceReason}</p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
          <ImportanceOverrideButton
            aiImportance={item.aiImportance}
            importanceOverride={item.importanceOverride}
            overrideNote={item.overrideNote}
            onSave={(override, note) =>
              onPatch(item, { importanceOverride: override, overrideNote: note })
            }
          />
          <ReadStarButtons
            isRead={item.isRead}
            isStarred={item.isStarred}
            onToggleRead={() => onPatch(item, { isRead: !item.isRead })}
            onToggleStar={() => onPatch(item, { isStarred: !item.isStarred })}
          />
        </div>
      </div>
    </div>
  )
}
