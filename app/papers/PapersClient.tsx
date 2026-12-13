'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import {
  formatCnDate,
  ImportanceBadge,
  ImportanceOverrideButton,
  InfoTip,
  ReadStarButtons,
  type UiImportance,
} from '@/app/components/ItemControls'
import BatchActions from './BatchActions'
import DeleteButton from './DeleteButton'

interface PaperRow {
  id: string
  arxivId: string
  title: string
  authors: string
  categories: string
  summaryZh: string | null
  publishedAt: string
  status: string
  aiImportance: string
  importanceOverride: string | null
  importanceRule: string | null
  importanceReason: string | null
  overrideNote: string | null
  isRead: boolean
  isStarred: boolean
}

export default function PapersClient({
  initialPapers,
  filters,
}: {
  initialPapers: PaperRow[]
  filters: {
    status?: string
    importance?: string
    q?: string
    read?: string
    starred?: string
    from?: string
    to?: string
  }
}) {
  const router = useRouter()
  const [papers, setPapers] = useState(initialPapers)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [q, setQ] = useState(filters.q || '')
  const [from, setFrom] = useState(filters.from || '')
  const [to, setTo] = useState(filters.to || '')

  const allIds = papers.map((p) => p.arxivId)
  const isAllSelected = papers.length > 0 && selectedIds.size === papers.length

  function navigateWith(patch: Record<string, string | undefined>) {
    const merged: Record<string, string | undefined> = {
      status: filters.status,
      importance: filters.importance,
      q,
      read: filters.read,
      starred: filters.starred,
      from,
      to,
      ...patch,
    }
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) {
      if (v && v.trim()) params.set(k, v.trim())
    }
    const qs = params.toString()
    router.push(qs ? `/papers?${qs}` : '/papers')
  }

  function toggleSelect(id: string) {
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedIds(next)
  }

  function toggleSelectAll() {
    setSelectedIds(isAllSelected ? new Set() : new Set(allIds))
  }

  async function patchPaper(
    arxivId: string,
    body: {
      isRead?: boolean
      isStarred?: boolean
      importanceOverride?: UiImportance | null
      overrideNote?: string
    }
  ) {
    const res = await fetch(`/api/papers/${encodeURIComponent(arxivId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) return
    setPapers((prev) =>
      prev.map((row) =>
        row.arxivId === arxivId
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
      )
    )
  }

  async function handleBatchMarkRead() {
    if (selectedIds.size === 0) return
    const res = await fetch('/api/papers/batch', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ arxivIds: Array.from(selectedIds), isRead: true }),
    })
    if (res.ok) {
      setPapers((prev) =>
        prev.map((p) => (selectedIds.has(p.arxivId) ? { ...p, isRead: true } : p))
      )
      setSelectedIds(new Set())
    }
  }

  const importanceOptions = [
    { value: '', label: '全部级别' },
    { value: 'major', label: '重大' },
    { value: 'notable', label: '关注' },
    { value: 'normal', label: '常规' },
  ]

  const statusOptions = [
    { value: '', label: '全部状态' },
    { value: 'pending', label: '待总结' },
    { value: 'summarized', label: '已总结' },
    { value: 'notified', label: '已告警' },
    { value: 'analyzed', label: '已分析' },
  ]

  return (
    <div className="space-y-4">
      <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {importanceOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => navigateWith({ importance: option.value || undefined })}
              className={`px-2.5 py-1 rounded-full text-xs border ${
                (filters.importance || '') === option.value
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {option.label}
            </button>
          ))}
          <span className="w-px h-4 bg-gray-200 mx-1" aria-hidden="true" />
          <button
            type="button"
            onClick={() => navigateWith({ read: filters.read === 'false' ? undefined : 'false' })}
            className={`px-2.5 py-1 rounded-full text-xs border ${
              filters.read === 'false'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
            }`}
          >
            未读
          </button>
          <button
            type="button"
            onClick={() =>
              navigateWith({ starred: filters.starred === 'true' ? undefined : 'true' })
            }
            className={`px-2.5 py-1 rounded-full text-xs border ${
              filters.starred === 'true'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
            }`}
          >
            收藏
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            navigateWith({ q, from, to })
          }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2"
        >
          <div className="relative lg:col-span-2">
            <Search size={14} className="absolute left-3 top-2.5 text-gray-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索标题、作者或 arXiv ID..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-500"
            />
          </div>

          <select
            value={filters.status || ''}
            onChange={(e) => navigateWith({ status: e.target.value || undefined })}
            className="px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg bg-white"
          >
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg bg-white"
          />

          <div className="flex gap-1.5 lg:col-span-2">
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg bg-white"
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

      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <BatchActions selectedIds={Array.from(selectedIds)} onDone={() => window.location.reload()} />
          <button
            type="button"
            onClick={handleBatchMarkRead}
            className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
          >
            批量已读
          </button>
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={toggleSelectAll}
                    className="rounded border-gray-300"
                  />
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 whitespace-nowrap">
                  重要度
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 min-w-[280px]">
                  论文
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 whitespace-nowrap">
                  日期
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 whitespace-nowrap">
                  状态
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 whitespace-nowrap">
                  操作
                </th>
              </tr>
            </thead>
            <tbody>
              {papers.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-gray-400">
                    暂无匹配论文
                  </td>
                </tr>
              )}
              {papers.map((paper) => (
                <tr
                  key={paper.id}
                  className={`border-b border-gray-100 hover:bg-gray-50 ${
                    paper.isRead ? 'opacity-60' : ''
                  }`}
                >
                  <td className="px-4 py-3 align-top">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(paper.arxivId)}
                      onChange={() => toggleSelect(paper.arxivId)}
                      className="rounded border-gray-300 mt-1"
                    />
                  </td>
                  <td className="px-4 py-3 align-top whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <ImportanceBadge
                        aiImportance={paper.aiImportance}
                        importanceOverride={paper.importanceOverride}
                        rule={paper.importanceRule}
                      />
                      {(paper.importanceReason || paper.overrideNote) && (
                        <InfoTip
                          text={[
                            paper.importanceReason ? `依据：${paper.importanceReason}` : '',
                            paper.overrideNote ? `纠偏：${paper.overrideNote}` : '',
                          ]
                            .filter(Boolean)
                            .join('\n')}
                        />
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top min-w-0 space-y-1">
                    <Link
                      href={`/paper/${paper.arxivId}`}
                      className="font-medium text-gray-900 hover:text-blue-700 line-clamp-2 block"
                    >
                      {paper.title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-400">
                      <span className="truncate max-w-md text-gray-500">{paper.authors}</span>
                      {paper.categories && (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                          {paper.categories.split(',')[0].trim()}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-gray-500 whitespace-nowrap tabular-nums">
                    {formatCnDate(paper.publishedAt)}
                  </td>
                  <td className="px-4 py-3 align-top whitespace-nowrap">
                    <StatusBadge status={paper.status} />
                  </td>
                  <td className="px-4 py-3 align-top whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <ImportanceOverrideButton
                        aiImportance={paper.aiImportance}
                        importanceOverride={paper.importanceOverride}
                        overrideNote={paper.overrideNote}
                        onSave={(override, note) =>
                          patchPaper(paper.arxivId, { importanceOverride: override, overrideNote: note })
                        }
                      />
                      <ReadStarButtons
                        isRead={paper.isRead}
                        isStarred={paper.isStarred}
                        onToggleRead={() => patchPaper(paper.arxivId, { isRead: !paper.isRead })}
                        onToggleStar={() => patchPaper(paper.arxivId, { isStarred: !paper.isStarred })}
                      />
                      <DeleteButton arxivId={paper.arxivId} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    new: 'bg-gray-100 text-gray-700',
    pending: 'bg-rose-100 text-rose-700',
    summarized: 'bg-blue-100 text-blue-700',
    notified: 'bg-emerald-100 text-emerald-700',
    analyzing: 'bg-amber-100 text-amber-700',
    analyzed: 'bg-purple-100 text-purple-700',
  }
  const labels: Record<string, string> = {
    new: '新论文',
    pending: '待总结',
    summarized: '已总结',
    notified: '已告警',
    analyzing: '分析中',
    analyzed: '已分析',
  }
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-xs whitespace-nowrap ${
        styles[status] || styles.new
      }`}
    >
      {labels[status] || status}
    </span>
  )
}
