'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function AnalyzeButton({
  arxivId,
  status,
}: {
  arxivId: string
  status: string
}) {
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleAnalyze() {
    if (!confirm('深入分析完整论文会消耗较多 LLM token，是否继续？')) return

    setLoading(true)
    try {
      const res = await fetch(`/api/papers/${encodeURIComponent(arxivId)}/analyze`, {
        method: 'POST',
      })
      if (res.ok) {
        router.refresh()
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        alert(data.error || '分析失败')
      }
    } catch (caught: unknown) {
      alert(caught instanceof Error ? caught.message : '分析失败')
    } finally {
      setLoading(false)
    }
  }

  if (status === 'analyzed') {
    return (
      <span className="px-4 py-2 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-sm font-medium">
        已完成深度分析
      </span>
    )
  }

  if (status === 'analyzing') {
    return (
      <span className="px-4 py-2 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl text-sm font-medium">
        深度分析中...
      </span>
    )
  }

  return (
    <button
      type="button"
      onClick={handleAnalyze}
      disabled={loading}
      className="px-4 py-2 bg-stone-900 text-[#faf8f4] rounded-xl text-sm font-medium hover:bg-stone-800 disabled:opacity-50 transition-colors"
    >
      {loading ? '分析中...' : '深入分析完整论文'}
    </button>
  )
}
