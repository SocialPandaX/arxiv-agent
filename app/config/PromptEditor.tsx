'use client'

import { useEffect, useState } from 'react'

type Prompt = {
  name: string
  content: string
}

const PROMPT_META: Record<string, { label: string; hint: string; rows?: number }> = {
  'user-interests': {
    label: '个人关注方向',
    hint: '同时注入资讯与论文重要度分级，填写你最在意的模型、产品、订阅和研究方向',
    rows: 5,
  },
  'news-major-rules': {
    label: '资讯 major 重大白名单',
    hint: '强制白名单条款；建议保留 N1/N2/N3 编号，未命中明确条款将被代码自动降级',
    rows: 7,
  },
  'paper-major-rules': {
    label: '论文 major 重大白名单',
    hint: '强制白名单条款；建议保留 P1/P2/P3 编号，未命中明确条款将被代码自动降级',
    rows: 6,
  },
  'rss-digest-extract': {
    label: 'RSS 汇总型晚报拆解提示词',
    hint: '用于将《AI晚报》等合集拆成独立事实事件',
    rows: 8,
  },
  'rss-article-extract': {
    label: 'RSS 单条文章提炼提示词',
    hint: '用于普通单篇 RSS 源（mode = article）',
    rows: 4,
  },
  'summarize-abstract': {
    label: '论文摘要总结提示词',
    hint: '控制 arXiv 论文中文摘要的语气和长度',
    rows: 6,
  },
  'daily-summary': {
    label: '每日综合简报总览提示词',
    hint: '概括周期内资讯与论文的 80–140 字总览',
    rows: 4,
  },
  'weekly-summary': {
    label: '周报 / 近 N 天补课总览提示词',
    hint: '提炼跨天趋势与主线的 150–260 字总览',
    rows: 4,
  },
  'analyze-paper': {
    label: '论文 PDF 深度分析提示词',
    hint: '用于论文详情页点击深入分析时的全文解析',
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
      if (res.ok) setFeedback({ ok: true, text: '全部提示词已保存' })
      else setFeedback({ ok: false, text: '保存失败' })
    } catch {
      setFeedback({ ok: false, text: '保存失败' })
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="text-sm text-stone-400">加载提示词中...</p>

  return (
    <div className="space-y-4">
      {prompts.map((prompt) => {
        const meta = PROMPT_META[prompt.name]
        return (
          <div
            key={prompt.name}
            className="bg-white border border-stone-200/90 rounded-2xl p-5 shadow-xs space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-semibold text-stone-900">
                {meta?.label || prompt.name}
              </label>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-500">
                {prompt.name}
              </span>
            </div>
            {meta?.hint && <p className="text-xs text-stone-500">{meta.hint}</p>}
            <textarea
              value={prompt.content}
              onChange={(e) => updateContent(prompt.name, e.target.value)}
              rows={meta?.rows ?? 6}
              className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl bg-[#faf8f4]/60 focus:bg-white font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-stone-800"
            />
          </div>
        )
      })}

      {feedback && (
        <div
          className={`text-sm px-4 py-3 rounded-xl border ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="px-5 py-2.5 bg-stone-900 text-[#faf8f4] text-sm font-medium rounded-xl hover:bg-stone-800 disabled:opacity-50 shadow-xs transition-colors"
      >
        {saving ? '保存中...' : '保存全部提示词'}
      </button>
    </div>
  )
}
