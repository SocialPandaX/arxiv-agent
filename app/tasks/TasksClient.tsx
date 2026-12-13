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
  { key: 'arxiv', label: '抓取论文', desc: '拉取 arXiv 并摘要分级' },
  { key: 'rss', label: '抓取 RSS', desc: '拆解晚报事件并分级' },
  { key: 'digest', label: '生成今日简报', desc: '归档汇总并检查重大告警' },
  { key: 'weekly', label: '生成并发送周报', desc: '汇总近 7 天并发送邮件' },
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
        setRunFeedback({
          ok: false,
          text: data.error || data.message || `执行失败 (${res.status})`,
        })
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
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {healthCards.map((card) => {
          const isFailing = card.state.consecutiveFailures > 0
          const isOk = card.state.lastStatus === 'success'
          return (
            <div
              key={card.key}
              className={`bg-white rounded-2xl border p-5 shadow-xs space-y-2 ${
                isFailing ? 'border-red-300 bg-red-50/35' : 'border-stone-200/90'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-stone-950">{card.label}</h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    isOk
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : isFailing
                        ? 'bg-red-50 text-red-800 border border-red-200'
                        : 'bg-stone-100 text-stone-500 border border-stone-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isOk ? 'bg-emerald-600' : isFailing ? 'bg-red-600' : 'bg-stone-400'
                    }`}
                  />
                  {isOk
                    ? '正常'
                    : isFailing
                      ? `连续失败 ${card.state.consecutiveFailures} 次`
                      : '待首次运行'}
                </span>
              </div>
              <p className="text-xs text-stone-500">{card.scheduleLabel}</p>
              {card.state.lastSuccessAt && (
                <p className="text-xs text-stone-400 tabular-nums">
                  上次成功：{formatCnDateTime(card.state.lastSuccessAt)}
                </p>
              )}
              {card.state.lastError && (
                <p className="text-xs text-red-800 bg-red-50/80 border border-red-200/70 rounded-lg px-2.5 py-1.5 line-clamp-2">
                  {card.state.lastError}
                </p>
              )}
            </div>
          )
        })}
      </div>

      <div className="bg-white border border-stone-200/90 rounded-2xl p-5 shadow-xs space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
          手动触发
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {MANUAL_JOBS.map((item) => {
            const active = runningJob === item.key
            return (
              <button
                key={item.key}
                type="button"
                disabled={runningJob !== null}
                onClick={() => triggerJob(item.key)}
                className="text-left p-3.5 rounded-xl border border-stone-200 bg-[#faf8f4]/70 hover:bg-stone-900 hover:text-[#faf8f4] hover:border-stone-900 group transition-all disabled:opacity-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {active ? '执行中...' : item.label}
                  </span>
                  <Play size={13} className="text-stone-400 group-hover:text-stone-200 shrink-0" />
                </div>
                <p className="text-[11px] text-stone-500 group-hover:text-stone-300 mt-1">
                  {item.desc}
                </p>
              </button>
            )
          })}
        </div>
      </div>

      {runFeedback && (
        <div
          className={`text-sm px-4 py-3 rounded-xl border ${
            runFeedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {runFeedback.text}
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 bg-[#f3efe7] border border-stone-200 rounded-xl px-4 py-3">
          <span className="text-xs text-stone-700 font-medium">已选择 {selectedIds.size} 条</span>
          <button
            type="button"
            onClick={handleBatchDelete}
            disabled={deleting}
            className="px-3 py-1.5 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
          >
            {deleting ? '删除中...' : '批量删除'}
          </button>
        </div>
      )}

      <div className="bg-white border border-stone-200/90 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#faf8f4] border-b border-stone-200">
              <tr>
                <th className="text-left px-4 py-3.5 w-10">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={toggleSelectAll}
                    className="rounded border-stone-300"
                  />
                </th>
                <th className="text-left px-4 py-3.5 text-xs font-semibold text-stone-600 whitespace-nowrap">
                  时间
                </th>
                <th className="text-left px-4 py-3.5 text-xs font-semibold text-stone-600 whitespace-nowrap">
                  任务类型
                </th>
                <th className="text-left px-4 py-3.5 text-xs font-semibold text-stone-600 whitespace-nowrap">
                  状态
                </th>
                <th className="text-left px-4 py-3.5 text-xs font-semibold text-stone-600">
                  执行摘要
                </th>
              </tr>
            </thead>
            <tbody>
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-stone-400">
                    暂无任务记录
                  </td>
                </tr>
              )}
              {tasks.map((task) => (
                <tr key={task.id} className="border-b border-stone-100 hover:bg-[#faf8f4]/70">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(task.id)}
                      onChange={() => toggleSelect(task.id)}
                      className="rounded border-stone-300"
                    />
                  </td>
                  <td className="px-4 py-3 text-xs text-stone-500 whitespace-nowrap tabular-nums">
                    {formatCnDateTime(task.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-stone-700 whitespace-nowrap">
                    {task.taskType}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-medium ${
                        task.status === 'success'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-red-50 text-red-800'
                      }`}
                    >
                      {task.status === 'success' ? '成功' : '失败'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-stone-700 text-xs leading-relaxed">
                    {task.message || '-'}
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
