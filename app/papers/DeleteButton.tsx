'use client'

import { useState } from 'react'
import { Trash2 } from 'lucide-react'

export default function DeleteButton({ arxivId }: { arxivId: string }) {
  const [deleting, setDeleting] = useState(false)

  async function handleDelete() {
    if (!confirm(`确定要删除论文 ${arxivId} 吗？此操作不可恢复。`)) return

    setDeleting(true)
    try {
      const res = await fetch(`/api/papers/${encodeURIComponent(arxivId)}`, {
        method: 'DELETE',
      })

      if (res.ok) {
        window.location.reload()
      } else {
        alert('删除失败')
      }
    } catch {
      alert('删除失败')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={deleting}
      title="删除论文"
      className="p-1.5 text-gray-400 hover:text-rose-600 rounded-md transition-colors disabled:opacity-50"
    >
      <Trash2 size={14} />
    </button>
  )
}
