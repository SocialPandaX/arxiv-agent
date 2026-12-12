'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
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
  daily: { label: '日报', style: 'bg-slate-100 text-slate-700' },
  weekly: { label: '周报', style: 'bg-indigo-100 text-indigo-700' },
  custom: { label: '补课', style: 'bg-emerald-100 text-emerald-700' },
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
        ...(data.papers || []).map((p: Record<string, unknown>) => ({
          kind: 'paper' as const,
          id: String(p.id),
          arxivId: String(p.arxivId),
          title: String(p.title),
          summary: String(p.summaryZh || String(p.summary || '').slice(0, 260)),
          sourceLabel: `${String(p.authors || '').split(',').slice(0, 3).join(', ')}${p.categories ? ` · ${String(p.categories).split(',')[0]}` : ''}`,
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
        })),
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
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">综合简报</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            未读 <span className="font-medium text-slate-800">{stats.unreadTotal}</span> 条
            {stats.unreadMajor > 0 && (
              <>
                {' · '}其中重大{' '}
                <span className="font-semibold text-rose-700">{stats.unreadMajor}</span> 条
              </>
            )}
            {stats.failingJobs > 0 && (
              <>
                {' · '}
                <Link
                  href="/tasks"
                  className="inline-flex items-center gap-1 text-rose-700 hover:underline font-medium"
                >
                  <AlertTriangle size={13} />
                  {stats.failingJobs} 个任务异常
                </Link>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {latestDaily && (
            <button
              type="button"
              onClick={() => selectDigest(latestDaily.id)}
              className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                detail?.id === latestDaily.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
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
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              最新周报
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCatchup((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg bg-slate-900 text-white hover:bg-slate-800"
          >
            <Sparkles size={14} />
            总结近 N 天
          </button>
        </div>
      </header>

      {showCatchup && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-700 mr-1">快捷补课：</span>
            {[3, 5, 7, 14].map((d) => (
              <button
                key={d}
                type="button"
                disabled={generating}
                onClick={() => generateCatchup({ days: d })}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:bg-slate-900 hover:text-white transition-colors disabled:opacity-50"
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
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
            />
            <span className="text-slate-400">至</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
            />
            <button
              type="button"
              disabled={generating || !customStart}
              onClick={() => generateCatchup({ startDate: customStart, endDate: customEnd || undefined })}
              className="px-3 py-1.5 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {generating ? '生成中...' : '生成区间简报'}
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="text-xs px-3.5 py-2 rounded-lg bg-slate-900 text-white flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
            关闭
          </button>
        </div>
      )}

      {summaries.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
          <p className="text-slate-700 font-medium">还没有生成任何综合简报</p>
          <p className="text-sm text-slate-500">
            可先在{' '}
            <Link href="/config" className="text-blue-600 hover:underline">
              配置页
            </Link>{' '}
            检查模型凭据、通知邮箱与追踪源，然后前往{' '}
            <Link href="/tasks" className="text-blue-600 hover:underline">
              任务页
            </Link>{' '}
            手动抓取并生成首期简报。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="p-3 border-b border-slate-100 flex items-center gap-1">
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
                  className={`flex-1 py-1 text-xs rounded-md transition-colors ${
                    filterType === key
                      ? 'bg-slate-900 text-white font-medium'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="divide-y divide-slate-100 max-h-[70vh] overflow-y-auto">
              {visibleSummaries.length === 0 && (
                <p className="p-6 text-center text-xs text-slate-400">暂无该类型简报</p>
              )}
              {visibleSummaries.map((item) => {
                const meta = TYPE_META[item.type] || TYPE_META.daily
                const majorCount = item.counts.newsMajor + item.counts.papersMajor
                const active = detail?.id === item.id
                return (
                  <div
                    key={item.id}
                    className={`p-3 cursor-pointer transition-colors flex items-start justify-between gap-2 ${
                      active ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                    onClick={() => selectDigest(item.id)}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-1.5 py-0.5 text-[11px] font-medium rounded ${meta.style}`}>
                          {meta.label}
                        </span>
                        {majorCount > 0 && (
                          <span className="px-1.5 py-0.5 text-[11px] font-medium rounded bg-rose-100 text-rose-700">
                            重大 {majorCount}
                          </span>
                        )}
                        {item.emailSent && (
                          <span title="已发送邮件" className="text-slate-400">
                            <Mail size={12} />
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-900 truncate mt-1">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        资讯 {item.counts.newsTotal} · 论文 {item.counts.papersTotal} ·{' '}
                        {formatCnDateTime(item.createdAt)}
                      </p>
                    </div>
                    {item.type === 'custom' && (
                      <button
                        type="button"
                        title="删除补课简报"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDeleteDigest(item.id)
                        }}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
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
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
                加载简报中...
              </div>
            ) : detail ? (
              <>
                <article className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                            (TYPE_META[detail.type] || TYPE_META.daily).style
                          }`}
                        >
                          {(TYPE_META[detail.type] || TYPE_META.daily).label}
                        </span>
                        <span className="text-xs text-slate-500">
                          {formatCnDate(detail.periodStart)} – {formatCnDate(detail.periodEnd)}
                        </span>
                        {detail.emailSent && (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <Mail size={11} />
                            已发邮件{detail.hadImage ? '（含内嵌配图）' : ''}
                          </span>
                        )}
                      </div>
                      <h2 className="text-xl font-bold text-slate-900 mt-2">{detail.title}</h2>
                    </div>

                    <button
                      type="button"
                      disabled={markingAll}
                      onClick={handleMarkDigestRead}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-50 shrink-0"
                    >
                      <CheckCheck size={14} />
                      {markingAll ? '处理中...' : '标记本期已读'}
                    </button>
                  </div>

                  <div className="p-4 rounded-lg bg-slate-50 border-l-4 border-slate-900 text-sm leading-7 text-slate-700 whitespace-pre-line">
                    {detail.overview}
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                    <span>资讯 {detail.snapshot.counts.newsTotal} 条</span>
                    <span>论文 {detail.snapshot.counts.papersTotal} 篇</span>
                    <span>重大 {liveMajor.length} 条</span>
                    <span>值得关注 {liveNotable.length} 条</span>
                    {detail.snapshot.counts.suppressedMajorNews > 0 && (
                      <span className="text-amber-700">
                        72h 去重抑制告警 {detail.snapshot.counts.suppressedMajorNews} 条
                      </span>
                    )}
                  </div>
                </article>

                {liveMajor.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-rose-800 px-1">
                      重大动态（{liveMajor.length}）
                    </h3>
                    {liveMajor.map((item) => (
                      <DigestItemCard key={`${item.kind}-${item.id}`} item={item} onPatch={patchItem} />
                    ))}
                  </div>
                )}

                {liveNotable.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-slate-800 px-1">
                      值得关注（{liveNotable.length}）
                    </h3>
                    {liveNotable.map((item) => (
                      <DigestItemCard key={`${item.kind}-${item.id}`} item={item} onPatch={patchItem} />
                    ))}
                  </div>
                )}

                {liveNormal.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowNormal((v) => !v)}
                      className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <span>常规归档（{liveNormal.length} 条）</span>
                      {showNormal ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>
                    {showNormal && (
                      <div className="p-4 pt-0 space-y-3 border-t border-slate-100">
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
                  <footer className="text-xs text-slate-500 px-1 space-y-1">
                    {detail.snapshot.healthSummary && <p>{detail.snapshot.healthSummary}</p>}
                    {detail.snapshot.models && (
                      <p>
                        总览模型：{detail.snapshot.models.summaryModel} · 邮件配图：
                        {detail.snapshot.models.imageModel}
                      </p>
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

function DigestItemCard({
  item,
  onPatch,
  compact = false,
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
}) {
  return (
    <div
      className={`bg-white border border-slate-200 rounded-xl ${
        compact ? 'p-4' : 'p-5 shadow-xs'
      } transition-opacity ${item.isRead ? 'opacity-65' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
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
                72h去重未重推
              </span>
            )}
            <span className="text-xs text-slate-400">
              {item.sourceLabel} · {formatCnDate(item.publishedAt)}
            </span>
          </div>

          <h4 className="font-semibold text-slate-900 leading-snug">
            {item.kind === 'paper' && item.arxivId ? (
              <Link href={`/paper/${item.arxivId}`} className="hover:text-blue-700">
                {item.title}
              </Link>
            ) : (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-blue-700 inline-flex items-center gap-1"
              >
                {item.title}
                <ExternalLink size={13} className="shrink-0 text-slate-400" />
              </a>
            )}
          </h4>

          <p className="text-sm text-slate-600 leading-relaxed">{item.summary}</p>

          {item.importanceReason && (
            <p className="text-xs text-slate-500 bg-slate-50 px-2.5 py-1.5 rounded-md">
              判定依据：{item.importanceReason}
            </p>
          )}
          {item.overrideNote && (
            <p className="text-xs text-amber-800 bg-amber-50 px-2.5 py-1 rounded-md">
              人工纠偏备注：{item.overrideNote}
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
