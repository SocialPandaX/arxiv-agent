'use client'

import { useState } from 'react'
import { Play } from 'lucide-react'
import { formatCnDateTime } from '@/app/components/ItemControls'
import type { JobHealthState } from '@/types'

interface TaskLogRow {
  id: string
  taskType: string
  status: string
  message: string | null
  createdAt: string
}

interface HealthCardItem {
  key: string
  label: string
  scheduleLabel: string
  state: JobHealthState
}

const MANUAL_JOBS = [
  { key: 'arxiv', label: '抓取论文' },
  { key: 'rss', label: '抓取 RSS' },
  { key: 'digest', label: '生成今日简报 & 告警' },
  { key: 'weekly', label: '生成并发送周报' },
] as const

export default function TasksClient({
  tasks,
  healthCards,
}: {
  tasks: TaskLogRow[]
  healthCards: HealthCardItem[]
}) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState(false)
  const [runningJob, setRunningJob] = useState<string | null>(null)
  const [runFeedback, setRunFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const allIds = tasks.map((t) => t.id)
  const isAllSelected = tasks.length > 0 && selectedIds.size === tasks.length

  function toggleSelect(id: string) {
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedIds(next)
  }

  function toggleSelectAll() {
    setSelectedIds(isAllSelected ? new Set() : new Set(allIds))
  }

  async function triggerJob(job: (typeof MANUAL_JOBS)[number]['key']) {
    if (job === 'weekly' && !confirm('确定立即生成一份过去 7 天的周报并尝试发送邮件吗？')) {
      return
    }
    setRunningJob(job)
    setRunFeedback(null)
    try {
      const res = await fetch('/api/jobs/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setRunFeedback({ ok: true, text: data.message || '执行完成，即将刷新日志...' })
        setTimeout(() => window.location.reload(), 1200)
      } else {
        setRunFeedback({ ok: false, text: data.error || data.message || `执行失败 (${res.status})` })
      }
    } catch {
      setRunFeedback({ ok: false, text: '请求失败或执行超时，请稍后刷新查看任务日志' })
    } finally {
      setRunningJob(null)
    }
  }

  async function handleBatchDelete() {
    if (!confirm(`确定要删除选中的 ${selectedIds.size} 条日志吗？此操作不可恢复。`)) return
    setDeleting(true)
    try {
      const res = await fetch('/api/tasks/batch', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      })
      if (res.ok) window.location.reload()
      else alert('批量删除失败')
    } catch {
      alert('批量删除失败')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {healthCards.map((card) => {
          const isFailing = card.state.consecutiveFailures > 0
          return (
            <div
              key={card.key}
              className={`bg-white rounded-xl border p-4 shadow-xs space-y-1.5 ${
                isFailing ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">{card.label}</h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    card.state.lastStatus === 'success'
                      ? 'bg-emerald-100 text-emerald-700'
                      : card.state.lastStatus === 'failure'
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {card.state.lastStatus === 'success'
                    ? '正常'
                    : card.state.lastStatus === 'failure'
                      ? `连续失败 ${card.state.consecutiveFailures} 次`
                      : '待首次运行'}
                </span>
              </div>
              <p className="text-xs text-slate-500">{card.scheduleLabel}</p>
              {card.state.lastSuccessAt && (
                <p className="text-xs text-slate-400">
                  上次成功：{formatCnDateTime(card.state.lastSuccessAt)}
                </p>
              )}
              {card.state.lastError && (
                <p className="text-xs text-rose-700 line-clamp-2 pt-1">{card.state.lastError}</p>
              )}
            </div>
          )
        })}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center gap-2.5">
        <span className="text-sm font-medium text-slate-700 mr-1">手动触发：</span>
        {MANUAL_JOBS.map((item) => (
          <button
            key={item.key}
            type="button"
            disabled={runningJob !== null}
            onClick={() => triggerJob(item.key)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-900 hover:text-white transition-colors disabled:opacity-50"
          >
            <Play size={12} />
            {runningJob === item.key ? '执行中...' : item.label}
          </button>
        ))}
      </div>

      {runFeedback && (
        <div
          className={`text-sm px-4 py-2.5 rounded-lg border ${
            runFeedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {runFeedback.text}
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">
          <span className="text-sm text-blue-700 font-medium">已选择 {selectedIds.size} 条</span>
          <button
            type="button"
            onClick={handleBatchDelete}
            disabled={deleting}
            className="px-3 py-1.5 text-sm bg-rose-600 text-white rounded hover:bg-rose-700 disabled:opacity-50"
          >
            {deleting ? '删除中...' : '批量删除'}
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={toggleSelectAll}
                    className="rounded border-slate-300"
                  />
                </th>
                <th className="text-left px-4 py-3 font-medium text-slate-700 whitespace-nowrap">时间</th>
                <th className="text-left px-4 py-3 font-medium text-slate-700 whitespace-nowrap">任务类型</th>
                <th className="text-left px-4 py-3 font-medium text-slate-700 whitespace-nowrap">状态</th>
                <th className="text-left px-4 py-3 font-medium text-slate-700">消息</th>
              </tr>
            </thead>
            <tbody>
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    暂无任务记录
                  </td>
                </tr>
              )}
              {tasks.map((task) => (
                <tr key={task.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(task.id)}
                      onChange={() => toggleSelect(task.id)}
                      className="rounded border-slate-300"
                    />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                    {formatCnDateTime(task.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{task.taskType}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs ${
                        task.status === 'success'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {task.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-700 text-xs">{task.message || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
