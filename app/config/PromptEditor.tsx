'use client'

import { useEffect, useState } from 'react'
import { InfoTip } from '@/app/components/ItemControls'

type Prompt = {
  name: string
  content: string
}

const PROMPT_META: Record<string, { label: string; hint: string; rows?: number }> = {
  'user-interests': {
    label: '个人关注方向',
    hint: '同时注入资讯与论文重要度分级。',
    rows: 5,
  },
  'news-major-rules': {
    label: '资讯 major 白名单',
    hint: '建议保留 N1/N2/N3 编号，未命中明确条款将被自动降级。',
    rows: 7,
  },
  'paper-major-rules': {
    label: '论文 major 白名单',
    hint: '建议保留 P1/P2/P3 编号，未命中明确条款将被自动降级。',
    rows: 6,
  },
  'rss-digest-extract': {
    label: 'RSS 汇总晚报拆解',
    hint: '将《AI晚报》等合集拆成独立事实事件。',
    rows: 8,
  },
  'rss-article-extract': {
    label: 'RSS 单条文章提炼',
    hint: '用于 mode = article 的普通单篇源。',
    rows: 4,
  },
  'summarize-abstract': {
    label: '论文摘要总结',
    hint: '控制 arXiv 论文中文摘要的语气和长度。',
    rows: 6,
  },
  'daily-summary': {
    label: '每日简报总览',
    hint: '概括周期内资讯与论文的 80–140 字总览。',
    rows: 4,
  },
  'weekly-summary': {
    label: '周报与补课总览',
    hint: '提炼跨天趋势与主线的 150–260 字总览。',
    rows: 4,
  },
  'analyze-paper': {
    label: '论文 PDF 深度分析',
    hint: '用于论文详情页点击深入分析时的全文解析。',
    rows: 6,
  },
}

export default function PromptEditor() {
  const [prompts, setPrompts] = useState<Prompt[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let active = true
    fetch('/api/prompts')
      .then((r) => (r.ok ? r.json() : { prompts: [] }))
      .then((data) => {
        if (!active) return
        setPrompts(data.prompts || [])
        setLoading(false)
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  function updateContent(name: string, content: string) {
    setPrompts((prev) => prev.map((p) => (p.name === name ? { ...p, content } : p)))
  }

  async function handleSave() {
    setSaving(true)
    setFeedback(null)
    try {
      const res = await fetch('/api/prompts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompts }),
      })
      if (res.ok) setFeedback({ ok: true, text: '已保存' })
      else setFeedback({ ok: false, text: '保存失败' })
    } catch {
      setFeedback({ ok: false, text: '保存失败' })
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="text-sm text-gray-400">加载中...</p>

  return (
    <div className="space-y-4">
      {prompts.map((prompt) => {
        const meta = PROMPT_META[prompt.name]
        return (
          <div
            key={prompt.name}
            className="bg-white border border-gray-200 rounded-xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label className="text-sm font-medium text-gray-800">
                  {meta?.label || prompt.name}
                </label>
                {meta?.hint && <InfoTip text={meta.hint} />}
              </div>
              <span className="text-[11px] font-mono text-gray-400">{prompt.name}</span>
            </div>
            <textarea
              value={prompt.content}
              onChange={(e) => updateContent(prompt.name, e.target.value)}
              rows={meta?.rows ?? 6}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono text-xs leading-relaxed focus:ring-2 focus:ring-slate-500 focus:border-transparent"
            />
          </div>
        )
      })}

      {feedback && (
        <div
          className={`text-sm px-4 py-2 rounded-lg border ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="px-5 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-50"
      >
        {saving ? '保存中...' : '保存提示词'}
      </button>
    </div>
  )
}
