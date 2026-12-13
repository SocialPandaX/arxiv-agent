'use client'

import { useEffect, useState } from 'react'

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
    if (!confirm('确定要删除这个任务吗？')) return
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

  if (loading) return <div className="text-sm text-stone-500">加载任务中...</div>

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-stone-950">arXiv 论文追踪任务</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            命中重大的论文与周报已统一由全局收件邮箱合并发送，不再按任务单独发信
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="px-4 py-2 bg-stone-900 text-[#faf8f4] rounded-xl hover:bg-stone-800 text-xs font-medium shrink-0"
        >
          + 新建任务
        </button>
      </div>

      {tasks.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
          还没有创建任何任务，点击右上角「新建任务」进行添加
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <div
              key={task.id}
              className={`bg-white border border-stone-200/90 rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                !task.enabled ? 'opacity-55' : ''
              }`}
            >
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-stone-950">{task.name}</h3>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                      task.enabled
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {task.enabled ? '启用' : '禁用'}
                  </span>
                </div>
                <p className="text-xs text-stone-600 font-mono truncate">{task.query}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
                  <span>最大抓取数量：{task.maxResults}</span>
                  {task.emailTo && <span>旧备注邮箱：{task.emailTo}</span>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => handleToggle(task)}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
                >
                  {task.enabled ? '禁用' : '启用'}
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(task)}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-stone-800 hover:bg-stone-100"
                >
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(task.id)}
                  className="px-2.5 py-1.5 rounded-lg text-red-700 hover:bg-red-50"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 bg-stone-950/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl shadow-xl border border-stone-200 p-6 w-full max-w-md space-y-4"
          >
            <h3 className="font-editorial text-lg font-semibold text-stone-950">
              {editingId ? '编辑任务' : '新建任务'}
            </h3>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">任务名称</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-stone-800"
                placeholder="AI 论文追踪"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                arXiv 搜索表达式
              </label>
              <input
                type="text"
                value={form.query}
                onChange={(e) => setForm({ ...form, query: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-stone-800"
                placeholder="cat:cs.AI"
                required
              />
              <p className="text-xs text-stone-500 mt-1">
                示例：cat:cs.AI、cat:cs.LG OR cat:cs.CL、all:large language model
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">最大抓取数量</label>
              <input
                type="number"
                value={form.maxResults}
                onChange={(e) => setForm({ ...form, maxResults: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                备注邮箱（已废弃，可选留空）
              </label>
              <input
                type="email"
                value={form.emailTo}
                onChange={(e) => setForm({ ...form, emailTo: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl"
                placeholder="统一在全局通知设置中配置收件人"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                className="rounded border-stone-300"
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
                className="flex-1 px-4 py-2 text-sm border border-stone-200 rounded-xl hover:bg-stone-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-4 py-2 text-sm font-medium bg-stone-900 text-[#faf8f4] rounded-xl hover:bg-stone-800 disabled:opacity-50"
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
