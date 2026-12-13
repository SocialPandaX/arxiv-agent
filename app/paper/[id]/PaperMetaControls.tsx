'use client'

import { useState } from 'react'
import {
  ImportanceBadge,
  ImportanceOverrideButton,
  ReadStarButtons,
  type UiImportance,
} from '@/app/components/ItemControls'

export default function PaperMetaControls({
  arxivId,
  initialAiImportance,
  initialOverride,
  initialRule,
  initialReason,
  initialNote,
  initialRead,
  initialStarred,
}: {
  arxivId: string
  initialAiImportance: string
  initialOverride: string | null
  initialRule: string | null
  initialReason: string | null
  initialNote: string | null
  initialRead: boolean
  initialStarred: boolean
}) {
  const [override, setOverride] = useState<string | null>(initialOverride)
  const [note, setNote] = useState<string | null>(initialNote)
  const [isRead, setIsRead] = useState(initialRead)
  const [isStarred, setIsStarred] = useState(initialStarred)

  async function patch(body: {
    isRead?: boolean
    isStarred?: boolean
    importanceOverride?: UiImportance | null
    overrideNote?: string
  }) {
    const res = await fetch(`/api/papers/${encodeURIComponent(arxivId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) return
    if (body.isRead !== undefined) setIsRead(body.isRead)
    if (body.isStarred !== undefined) setIsStarred(body.isStarred)
    if (body.importanceOverride !== undefined) {
      setOverride(body.importanceOverride)
      setNote(body.importanceOverride ? body.overrideNote || null : null)
    }
  }

  return (
    <div className="bg-white border border-stone-200/90 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-1.5">
        <ImportanceBadge
          aiImportance={initialAiImportance}
          importanceOverride={override}
          rule={initialRule}
        />
        {initialReason && <p className="text-xs text-stone-600">判定依据：{initialReason}</p>}
        {note && <p className="text-xs text-amber-800">人工纠偏备注：{note}</p>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <ImportanceOverrideButton
          aiImportance={initialAiImportance}
          importanceOverride={override}
          overrideNote={note}
          onSave={(nextOverride, nextNote) =>
            patch({ importanceOverride: nextOverride, overrideNote: nextNote })
          }
        />
        <ReadStarButtons
          isRead={isRead}
          isStarred={isStarred}
          onToggleRead={() => patch({ isRead: !isRead })}
          onToggleStar={() => patch({ isStarred: !isStarred })}
        />
      </div>
    </div>
  )
}
