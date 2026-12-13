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
  daily: { label: '日报', style: 'bg-stone-100 text-stone-700 border-stone-200' },
  weekly: { label: '周报', style: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  custom: { label: '补课', style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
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
      setNotice('加载简报失败，请稍后重试')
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
        setNotice(data.error || '生成补课简报失败')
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
      setNotice('生成补课简报失败')
    } finally {
      setGenerating(false)
    }
  }

  async function handleDeleteDigest(id: string) {
    if (!confirm('确定要删除这份简报记录吗？（不会删除底层的资讯与论文）')) return
    const res = await fetch(`/api/digests/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok) {
      setNotice('删除简报失败')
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
        setNotice('已将本期关联条目全部标为已读')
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
      <header className="pb-5 border-b border-stone-200/90 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="font-editorial text-3xl font-bold tracking-tight text-stone-950">
            综合简报
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-stone-200 text-stone-600">
              <span>未读</span>
              <strong className="text-stone-950 font-semibold">{stats.unreadTotal}</strong>
            </span>
            {stats.unreadMajor > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-800">
                <span>未读重大</span>
                <strong className="font-semibold">{stats.unreadMajor}</strong>
              </span>
            )}
            {stats.failingJobs > 0 && (
              <Link
                href="/tasks"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 transition-colors"
              >
                <AlertTriangle size={12} />
                <span>{stats.failingJobs} 个定时任务异常</span>
              </Link>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {latestDaily && (
            <button
              type="button"
              onClick={() => selectDigest(latestDaily.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors ${
                detail?.id === latestDaily.id
                  ? 'bg-stone-900 text-[#faf8f4] border-stone-900'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
              }`}
            >
              最新日报
            </button>
          )}
          {latestWeekly && (
            <button
              type="button"
              onClick={() => selectDigest(latestWeekly.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors ${
                detail?.id === latestWeekly.id
                  ? 'bg-stone-900 text-[#faf8f4] border-stone-900'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
              }`}
            >
              最新周报
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCatchup((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-stone-900 text-[#faf8f4] hover:bg-stone-800 shadow-xs transition-colors"
          >
            <Sparkles size={14} />
            总结近 N 天
          </button>
        </div>
      </header>

      {showCatchup && (
        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 mr-1">
              <CalendarRange size={14} className="text-stone-400" />
              快捷补课
            </span>
            {[3, 5, 7, 14].map((d) => (
              <button
                key={d}
                type="button"
                disabled={generating}
                onClick={() => generateCatchup({ days: d })}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-900 hover:text-[#faf8f4] hover:border-stone-900 transition-colors disabled:opacity-50"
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
              className="px-2.5 py-1.5 border border-stone-200 rounded-lg bg-[#faf8f4]"
            />
            <span className="text-stone-400">至</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2.5 py-1.5 border border-stone-200 rounded-lg bg-[#faf8f4]"
            />
            <button
              type="button"
              disabled={generating || !customStart}
              onClick={() =>
                generateCatchup({ startDate: customStart, endDate: customEnd || undefined })
              }
              className="px-3.5 py-1.5 bg-stone-900 text-[#faf8f4] rounded-lg hover:bg-stone-800 disabled:opacity-50"
            >
              {generating ? '生成中...' : '生成区间简报'}
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="text-xs px-4 py-2.5 rounded-xl bg-stone-900 text-[#faf8f4] flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-stone-300 hover:text-white"
          >
            关闭
          </button>
        </div>
      )}

      {summaries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-14 text-center space-y-3">
          <p className="font-editorial text-lg font-semibold text-stone-900">
            还没有生成任何综合简报
          </p>
          <p className="text-sm text-stone-500 max-w-md mx-auto leading-relaxed">
            可先在{' '}
            <Link href="/config" className="text-stone-900 underline underline-offset-4">
              配置页
            </Link>{' '}
            检查模型凭据、通知邮箱与追踪源，然后前往{' '}
            <Link href="/tasks" className="text-stone-900 underline underline-offset-4">
              任务页
            </Link>{' '}
            手动抓取并生成首期简报。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-stone-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-2.5 border-b border-stone-100 bg-[#faf8f4]/70 grid grid-cols-4 gap-1">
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
                  className={`py-1.5 text-xs rounded-lg transition-colors ${
                    filterType === key
                      ? 'bg-stone-900 text-[#faf8f4] font-medium'
                      : 'text-stone-600 hover:bg-stone-200/60'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="divide-y divide-stone-100 max-h-[72vh] overflow-y-auto">
              {visibleSummaries.length === 0 && (
                <p className="p-8 text-center text-xs text-stone-400">暂无该类型简报</p>
              )}
              {visibleSummaries.map((item) => {
                const meta = TYPE_META[item.type] || TYPE_META.daily
                const majorCount = item.counts.newsMajor + item.counts.papersMajor
                const active = detail?.id === item.id
                return (
                  <div
                    key={item.id}
                    className={`px-3.5 py-3.5 cursor-pointer transition-colors flex items-start justify-between gap-2 ${
                      active
                        ? 'bg-[#f3efe7] border-l-3 border-l-stone-900'
                        : 'hover:bg-stone-50 border-l-3 border-l-transparent'
                    }`}
                    onClick={() => selectDigest(item.id)}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${meta.style}`}
                        >
                          {meta.label}
                        </span>
                        {majorCount > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-red-50 text-red-800 border border-red-200">
                            重大 {majorCount}
                          </span>
                        )}
                        {item.emailSent && (
                          <span title="已发送邮件" className="text-emerald-700">
                            <Mail size={12} />
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-stone-900 truncate">
                        {cleanLegacyDisplayText(item.title)}
                      </p>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500">
                        <span className="flex items-center gap-2">
                          <span>资讯 {item.counts.newsTotal}</span>
                          <span>论文 {item.counts.papersTotal}</span>
                        </span>
                        <span className="text-stone-400 tabular-nums">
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
                        className="p-1 text-stone-400 hover:text-red-700 rounded-md"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </aside>

          <section className="lg:col-span-8 xl:col-span-9 space-y-6 min-w-0">
            {loadingId ? (
              <div className="bg-white border border-stone-200 rounded-2xl p-14 text-center text-sm text-stone-500">
                加载简报中...
              </div>
            ) : detail ? (
              <>
                <article className="bg-white border border-stone-200/90 rounded-2xl p-6 md:p-7 shadow-xs space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span
                          className={`px-2.5 py-0.5 text-xs font-medium rounded-md border ${
                            (TYPE_META[detail.type] || TYPE_META.daily).style
                          }`}
                        >
                          {(TYPE_META[detail.type] || TYPE_META.daily).label}
                        </span>
                        <span className="text-xs text-stone-500 tabular-nums">
                          {formatCnDate(detail.periodStart)} 至 {formatCnDate(detail.periodEnd)}
                        </span>
                        {detail.emailSent && (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                            <Mail size={11} />
                            已发邮件{detail.hadImage ? '（含内嵌配图）' : ''}
                          </span>
                        )}
                      </div>
                      <h2 className="font-editorial text-2xl font-bold text-stone-950 tracking-tight">
                        {cleanLegacyDisplayText(detail.title)}
                      </h2>
                    </div>

                    <button
                      type="button"
                      disabled={markingAll}
                      onClick={handleMarkDigestRead}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-stone-200 rounded-xl text-stone-700 hover:bg-stone-100 disabled:opacity-50 shrink-0 transition-colors"
                    >
                      <CheckCheck size={14} />
                      {markingAll ? '处理中...' : '标记本期已读'}
                    </button>
                  </div>

                  <div className="p-4 md:p-5 rounded-xl bg-[#faf8f4] border border-stone-200/70 border-l-4 border-l-stone-900 text-sm leading-7 text-stone-700 whitespace-pre-line">
                    {detail.overview}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    <MetricTile label="归档资讯" value={detail.snapshot.counts.newsTotal} />
                    <MetricTile label="归档论文" value={detail.snapshot.counts.papersTotal} />
                    <MetricTile label="重大动态" value={liveMajor.length} accent="major" />
                    <MetricTile label="值得关注" value={liveNotable.length} accent="notable" />
                  </div>

                  {detail.snapshot.counts.suppressedMajorNews > 0 && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-2">
                      另有 {detail.snapshot.counts.suppressedMajorNews} 条重大新闻因与近 72 小时已告警事件重复，已自动抑制邮件重推。
                    </p>
                  )}
                </article>

                {liveMajor.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-baseline justify-between px-1">
                      <h3 className="font-editorial text-base font-bold text-red-900">
                        重大动态
                      </h3>
                      <span className="text-xs text-red-700">{liveMajor.length} 条</span>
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
                      <h3 className="font-editorial text-base font-bold text-stone-900">
                        值得关注
                      </h3>
                      <span className="text-xs text-stone-500">{liveNotable.length} 条</span>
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
                  <div className="bg-white border border-stone-200/90 rounded-2xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowNormal((v) => !v)}
                      className="w-full px-5 py-4 flex items-center justify-between text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors"
                    >
                      <span>常规归档（{liveNormal.length} 条）</span>
                      {showNormal ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>
                    {showNormal && (
                      <div className="p-4 pt-2 space-y-3 border-t border-stone-100 bg-[#faf8f4]/50">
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
                  <footer className="text-xs text-stone-500 px-1 pt-2 border-t border-stone-200/70 space-y-1.5">
                    {detail.snapshot.healthSummary && (
                      <p>{cleanLegacyDisplayText(detail.snapshot.healthSummary)}</p>
                    )}
                    {detail.snapshot.models && (
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-stone-400">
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
      ? 'text-red-800'
      : accent === 'notable' && value > 0
        ? 'text-sky-800'
        : 'text-stone-900'
  return (
    <div className="rounded-xl border border-stone-200/80 bg-[#faf8f4]/70 px-3.5 py-2.5">
      <div className="text-[11px] text-stone-500">{label}</div>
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
  return (
    <div
      className={`bg-white border border-stone-200/90 rounded-2xl ${
        highlightMajor ? 'border-l-4 border-l-red-700' : ''
      } ${compact ? 'p-4' : 'p-5 shadow-xs'} transition-opacity ${
        item.isRead ? 'opacity-60' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-2 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2 py-0.5 text-[11px] font-medium rounded-md ${
                item.kind === 'paper'
                  ? 'bg-indigo-50 text-indigo-800'
                  : 'bg-stone-100 text-stone-700'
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
                className="px-2 py-0.5 text-[11px] rounded-md bg-amber-50 text-amber-800 border border-amber-200"
                title={item.suppressedReason}
              >
                72h 去重未重推
              </span>
            )}
          </div>

          <h4 className="text-base font-semibold text-stone-950 leading-snug">
            {item.kind === 'paper' && item.arxivId ? (
              <Link
                href={`/paper/${item.arxivId}`}
                className="hover:text-stone-600 transition-colors"
              >
                {item.title}
              </Link>
            ) : (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-stone-600 inline-flex items-center gap-1.5 transition-colors"
              >
                <span>{item.title}</span>
                <ExternalLink size={13} className="shrink-0 text-stone-400" />
              </a>
            )}
          </h4>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
            <span className="text-stone-500">{cleanLegacyDisplayText(item.sourceLabel)}</span>
            <span className="tabular-nums">{formatCnDate(item.publishedAt)}</span>
          </div>

          <p className="text-sm text-stone-600 leading-relaxed">{item.summary}</p>

          {item.importanceReason && (
            <p className="text-xs text-stone-600 bg-[#faf8f4] border border-stone-200/70 px-3 py-2 rounded-lg leading-relaxed">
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
