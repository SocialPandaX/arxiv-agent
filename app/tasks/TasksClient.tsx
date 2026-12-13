'use client'

import { useState } from 'react'
import { Play } from 'lucide-react'
import { formatCnDateTime, InfoTip } from '@/app/components/ItemControls'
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
  { key: 'digest', label: '生成今日简报' },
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
    if (job === 'weekly' && !confirm('确定立即生成过去 7 天的周报并发送邮件？')) {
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
        setRunFeedback({ ok: true, text: data.message || '执行完成' })
        setTimeout(() => window.location.reload(), 1200)
      } else {
        setRunFeedback({
          ok: false,
          text: data.error || data.message || `执行失败 (${res.status})`,
        })
      }
    } catch {
      setRunFeedback({ ok: false, text: '请求失败或超时，请稍后刷新日志' })
    } finally {
      setRunningJob(null)
    }
  }

  async function handleBatchDelete() {
    if (!confirm(`确定要删除选中的 ${selectedIds.size} 条日志？`)) return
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
      <header className="flex items-center gap-2">
        <h1 className="text-2xl font-bold text-gray-900">任务与运行状态</h1>
        <InfoTip text="单个定时环节连续失败 2 次会自动发送异常提醒邮件，恢复正常前不重复发送。" />
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {healthCards.map((card) => {
          const isFailing = card.state.consecutiveFailures > 0
          const isOk = card.state.lastStatus === 'success'
          return (
            <div
              key={card.key}
              className={`bg-white rounded-xl border p-4 shadow-xs space-y-1.5 ${
                isFailing ? 'border-rose-300 bg-rose-50/40' : 'border-gray-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-gray-900">{card.label}</h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${
                    isOk
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : isFailing
                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                        : 'bg-gray-100 text-gray-500 border border-gray-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isOk ? 'bg-emerald-600' : isFailing ? 'bg-rose-600' : 'bg-gray-400'
                    }`}
                  />
                  {isOk
                    ? '正常'
                    : isFailing
                      ? `连续失败 ${card.state.consecutiveFailures} 次`
                      : '待首次运行'}
                </span>
              </div>
              <p className="text-xs text-gray-500">{card.scheduleLabel}</p>
              {card.state.lastSuccessAt && (
                <p className="text-xs text-gray-400 tabular-nums">
                  上次成功：{formatCnDateTime(card.state.lastSuccessAt)}
                </p>
              )}
              {card.state.lastError && (
                <p className="text-xs text-rose-700 line-clamp-2 pt-0.5">{card.state.lastError}</p>
              )}
            </div>
          )
        })}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center gap-2.5">
        <span className="text-sm font-medium text-gray-700 mr-1">手动触发</span>
        {MANUAL_JOBS.map((item) => (
          <button
            key={item.key}
            type="button"
            disabled={runningJob !== null}
            onClick={() => triggerJob(item.key)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-gray-50 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors disabled:opacity-50"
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
        <div className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5">
          <span className="text-xs text-blue-700 font-medium">已选择 {selectedIds.size} 条</span>
          <button
            type="button"
            onClick={handleBatchDelete}
            disabled={deleting}
            className="px-3 py-1.5 text-xs bg-rose-600 text-white rounded hover:bg-rose-700 disabled:opacity-50"
          >
            {deleting ? '删除中...' : '批量删除'}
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
                  时间
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 whitespace-nowrap">
                  任务类型
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 whitespace-nowrap">
                  状态
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-600">消息</th>
              </tr>
            </thead>
            <tbody>
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-400">
                    暂无任务记录
                  </td>
                </tr>
              )}
              {tasks.map((task) => (
                <tr key={task.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(task.id)}
                      onChange={() => toggleSelect(task.id)}
                      className="rounded border-gray-300"
                    />
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap tabular-nums">
                    {formatCnDateTime(task.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-700 whitespace-nowrap">
                    {task.taskType}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs ${
                        task.status === 'success'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {task.status === 'success' ? '成功' : '失败'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-700 text-xs">{task.message || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
