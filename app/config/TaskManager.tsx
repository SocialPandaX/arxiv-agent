'use client'

import { useEffect, useState } from 'react'
import { InfoTip } from '@/app/components/ItemControls'

interface Task {
  id: string
  name: string
  query: string
  maxResults: number
  emailTo: string | null
  enabled: boolean
  createdAt: string
}

interface TaskFormData {
  name: string
  query: string
  maxResults: string
  emailTo: string
  enabled: boolean
}

const emptyForm: TaskFormData = {
  name: '',
  query: '',
  maxResults: '50',
  emailTo: '',
  enabled: true,
}

export default function TaskManager() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<TaskFormData>(emptyForm)
  const [saving, setSaving] = useState(false)

  async function reloadTasks() {
    const res = await fetch('/api/tasks/config')
    if (res.ok) {
      const data = await res.json()
      setTasks(data)
    }
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    fetch('/api/tasks/config')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!active) return
        setTasks(data)
        setLoading(false)
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  function startEdit(task: Task) {
    setEditingId(task.id)
    setForm({
      name: task.name,
      query: task.query,
      maxResults: String(task.maxResults),
      emailTo: task.emailTo || '',
      enabled: task.enabled,
    })
    setShowForm(true)
  }

  function startCreate() {
    setEditingId(null)
    setForm(emptyForm)
    setShowForm(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)

    const url = editingId ? `/api/tasks/config/${editingId}` : '/api/tasks/config'
    const method = editingId ? 'PUT' : 'POST'

    await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: form.name,
        query: form.query,
        maxResults: form.maxResults,
        emailTo: form.emailTo,
        enabled: form.enabled,
      }),
    })

    setSaving(false)
    setShowForm(false)
    setForm(emptyForm)
    setEditingId(null)
    reloadTasks()
  }

  async function handleDelete(id: string) {
    if (!confirm('确定要删除这个任务？')) return
    await fetch(`/api/tasks/config/${id}`, { method: 'DELETE' })
    reloadTasks()
  }

  async function handleToggle(task: Task) {
    await fetch(`/api/tasks/config/${task.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: task.name,
        query: task.query,
        maxResults: task.maxResults,
        emailTo: task.emailTo,
        enabled: !task.enabled,
      }),
    })
    reloadTasks()
  }

  if (loading) return <div className="text-sm text-gray-500">加载中...</div>

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-semibold text-gray-900">arXiv 追踪任务</h2>
          <InfoTip text="命中重大的论文和周报已统一由全局收件邮箱合并发送，不再按任务单独发信。" />
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="px-3.5 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 text-xs font-medium shrink-0"
        >
          + 新建任务
        </button>
      </div>

      {tasks.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-sm text-gray-500">
          暂无追踪任务
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <div
              key={task.id}
              className={`bg-white border border-gray-200 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                !task.enabled ? 'opacity-55' : ''
              }`}
            >
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-medium text-gray-900">{task.name}</h3>
                  <span
                    className={`text-xs px-2 py-0.5 rounded ${
                      task.enabled
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {task.enabled ? '启用' : '禁用'}
                  </span>
                </div>
                <p className="text-xs text-gray-600 font-mono truncate">{task.query}</p>
                <p className="text-xs text-gray-400">最大抓取 {task.maxResults} 篇</p>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-sm">
                <button
                  type="button"
                  onClick={() => handleToggle(task)}
                  className="text-gray-500 hover:text-gray-800 px-2"
                >
                  {task.enabled ? '禁用' : '启用'}
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(task)}
                  className="text-blue-600 hover:text-blue-800 px-2"
                >
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(task.id)}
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
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md space-y-4"
          >
            <h3 className="text-lg font-semibold text-gray-900">
              {editingId ? '编辑任务' : '新建任务'}
            </h3>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">任务名称</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-500"
                placeholder="AI 论文追踪"
                required
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
                <span>arXiv 搜索表达式</span>
                <InfoTip text="示例：cat:cs.AI、cat:cs.LG OR cat:cs.CL、all:large language model。" />
              </label>
              <input
                type="text"
                value={form.query}
                onChange={(e) => setForm({ ...form, query: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-slate-500"
                placeholder="cat:cs.AI"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">最大抓取数量</label>
              <input
                type="number"
                value={form.maxResults}
                onChange={(e) => setForm({ ...form, maxResults: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                className="rounded border-gray-300"
              />
              启用此任务
            </label>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false)
                  setEditingId(null)
                }}
                className="flex-1 px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50"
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
