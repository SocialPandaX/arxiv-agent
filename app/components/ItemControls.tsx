'use client'

import { useState } from 'react'
import { Check, Circle, SlidersHorizontal, Star, X } from 'lucide-react'

export type UiImportance = 'major' | 'notable' | 'normal'

const LABELS: Record<UiImportance, string> = {
  major: '重大',
  notable: '关注',
  normal: '常规',
}

const STYLES: Record<UiImportance, string> = {
  major: 'bg-rose-100 text-rose-800 border-rose-200',
  notable: 'bg-sky-100 text-sky-800 border-sky-200',
  normal: 'bg-slate-100 text-slate-600 border-slate-200',
}

export function resolveUiImportance(ai: string, override?: string | null): UiImportance {
  const val = (override || ai || 'normal').toLowerCase()
  if (val === 'major' || val === 'notable') return val
  return 'normal'
}

export function formatCnDate(iso: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return iso
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

export function formatCnDateTime(iso: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return iso
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)
}

export function ImportanceBadge({
  aiImportance,
  importanceOverride,
  rule,
}: {
  aiImportance: string
  importanceOverride?: string | null
  rule?: string | null
}) {
  const level = resolveUiImportance(aiImportance, importanceOverride)
  const isOverridden = Boolean(importanceOverride)
  return (
    <span className="inline-flex items-center gap-1 flex-wrap">
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full border ${STYLES[level]}`}
        title={isOverridden ? `已人工纠正（AI 原判：${LABELS[resolveUiImportance(aiImportance)]}）` : 'AI 判定'}
      >
        {LABELS[level]}
        {isOverridden && <span className="text-[10px] opacity-75">·已纠偏</span>}
      </span>
      {level === 'major' && rule && !isOverridden && (
        <span className="px-1.5 py-0.5 text-[11px] rounded bg-amber-50 text-amber-800 border border-amber-200">
          {rule}
        </span>
      )}
    </span>
  )
}

export function ReadStarButtons({
  isRead,
  isStarred,
  onToggleRead,
  onToggleStar,
  disabled,
}: {
  isRead: boolean
  isStarred: boolean
  onToggleRead: () => void
  onToggleStar: () => void
  disabled?: boolean
}) {
  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={disabled}
        onClick={onToggleRead}
        title={isRead ? '标为未读' : '标为已读'}
        className={`p-1.5 rounded-md border text-xs transition-colors disabled:opacity-50 ${
          isRead
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
            : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-800'
        }`}
      >
        {isRead ? <Check size={14} /> : <Circle size={14} />}
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onToggleStar}
        title={isStarred ? '取消收藏' : '收藏'}
        className={`p-1.5 rounded-md border text-xs transition-colors disabled:opacity-50 ${
          isStarred
            ? 'bg-amber-50 border-amber-200 text-amber-600 hover:bg-amber-100'
            : 'bg-white border-slate-200 text-slate-400 hover:bg-slate-100 hover:text-amber-600'
        }`}
      >
        <Star size={14} className={isStarred ? 'fill-amber-500' : ''} />
      </button>
    </div>
  )
}

export function ImportanceOverrideButton({
  aiImportance,
  importanceOverride,
  overrideNote,
  onSave,
}: {
  aiImportance: string
  importanceOverride?: string | null
  overrideNote?: string | null
  onSave: (override: UiImportance | null, note: string) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState<UiImportance | 'auto'>(
    importanceOverride ? resolveUiImportance(aiImportance, importanceOverride) : 'auto'
  )
  const [note, setNote] = useState(overrideNote || '')
  const [saving, setSaving] = useState(false)

  function handleOpen() {
    setChoice(importanceOverride ? resolveUiImportance(aiImportance, importanceOverride) : 'auto')
    setNote(overrideNote || '')
    setOpen(true)
  }

  async function handleSubmit() {
    setSaving(true)
    try {
      await onSave(choice === 'auto' ? null : choice, note.trim())
      setOpen(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title="调整重要度（用于校准 AI）"
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      >
        <SlidersHorizontal size={12} />
        调级
      </button>

      {open && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
          onClick={() => !saving && setOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-sm p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">调整重要度 / AI 纠偏</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              AI 原始判定：<strong>{LABELS[resolveUiImportance(aiImportance)]}</strong>
              。手动纠正后（若配置页开启校准）将作为近期示例喂给后续分级。
            </p>

            <div className="grid grid-cols-4 gap-1.5">
              {(['auto', 'major', 'notable', 'normal'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setChoice(opt)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors ${
                    choice === opt
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt === 'auto' ? '恢复AI' : LABELS[opt]}
                </button>
              ))}
            </div>

            {choice !== 'auto' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  纠偏备注（可选）
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={200}
                  placeholder="例如：只是小版本微调，不算重大发布"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-500"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSubmit}
                className="px-3 py-1.5 text-xs bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {saving ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
