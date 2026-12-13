'use client'

import { useState } from 'react'
import { Check, Circle, HelpCircle, SlidersHorizontal, Star, X } from 'lucide-react'

export type UiImportance = 'major' | 'notable' | 'normal'

const LABELS: Record<UiImportance, string> = {
  major: '重大',
  notable: '关注',
  normal: '常规',
}

const STYLES: Record<UiImportance, string> = {
  major: 'bg-rose-50 text-rose-700 border-rose-200',
  notable: 'bg-sky-50 text-sky-700 border-sky-200',
  normal: 'bg-slate-100 text-slate-600 border-slate-200',
}

export function resolveUiImportance(ai: string, override?: string | null): UiImportance {
  const val = (override || ai || 'normal').toLowerCase()
  if (val === 'major' || val === 'notable') return val
  return 'normal'
}

export function cleanLegacyDisplayText(text: string): string {
  return text.replace(/\s*\u00b7\s*/g, ' ').replace(/\s{2,}/g, ' ').trim()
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

export function InfoTip({
  text,
  label,
  align = 'left',
}: {
  text: string
  label?: string
  align?: 'left' | 'right'
}) {
  const [pinned, setPinned] = useState(false)

  return (
    <span className="relative inline-flex items-center group">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setPinned((v) => !v)
        }}
        onBlur={() => setPinned(false)}
        aria-label={label || '查看说明'}
        className={
          label
            ? 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-gray-500 bg-gray-100 hover:bg-gray-200 hover:text-gray-800 transition-colors'
            : 'inline-flex items-center justify-center text-gray-400 hover:text-gray-700 transition-colors'
        }
      >
        <HelpCircle size={label ? 11 : 13} />
        {label && <span>{label}</span>}
      </button>
      <span
        role="tooltip"
        className={`pointer-events-none absolute bottom-full mb-2 z-40 w-64 max-w-[75vw] rounded-lg bg-slate-900 text-white text-[11px] leading-relaxed px-3 py-2 shadow-lg whitespace-pre-line transition-opacity ${
          align === 'right' ? 'right-0' : 'left-0'
        } ${pinned ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
      >
        {text}
      </span>
    </span>
  )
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
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full border ${STYLES[level]}`}
        title={
          isOverridden
            ? `已人工纠正（AI 原判：${LABELS[resolveUiImportance(aiImportance)]}）`
            : 'AI 判定'
        }
      >
        {LABELS[level]}
      </span>
      {isOverridden && (
        <span className="px-1.5 py-0.5 text-[11px] rounded bg-amber-50 text-amber-800 border border-amber-200">
          已纠偏
        </span>
      )}
      {level === 'major' && rule && !isOverridden && (
        <span className="px-1.5 py-0.5 text-[11px] font-mono rounded bg-amber-50 text-amber-800 border border-amber-200">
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
            : 'bg-white border-gray-200 text-gray-400 hover:bg-gray-100 hover:text-gray-800'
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
            : 'bg-white border-gray-200 text-gray-400 hover:bg-gray-100 hover:text-amber-600'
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
        title="调整重要度"
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-gray-200 bg-white text-xs text-gray-600 hover:bg-gray-100 hover:text-gray-900"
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
            className="bg-white rounded-xl shadow-xl border border-gray-200 w-full max-w-sm p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold text-gray-900">调整重要度</h3>
                <InfoTip text="手动纠偏后，最近最多 10 条样本会自动作为后续 AI 分级的参考示例（可在配置页关闭）。" />
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-gray-500">
              <span>AI 原判</span>
              <span
                className={`px-2 py-0.5 text-xs font-medium rounded-full border ${
                  STYLES[resolveUiImportance(aiImportance)]
                }`}
              >
                {LABELS[resolveUiImportance(aiImportance)]}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {(['auto', 'major', 'notable', 'normal'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setChoice(opt)}
                  className={`py-1.5 px-2 rounded-md text-xs font-medium border transition-colors ${
                    choice === opt
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {opt === 'auto' ? '恢复 AI' : LABELS[opt]}
                </button>
              ))}
            </div>

            {choice !== 'auto' && (
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
                placeholder="纠偏备注（可选，如：小版本微调不算重大）"
                className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-500"
              />
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 text-xs border border-gray-200 rounded-md text-gray-700 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSubmit}
                className="px-3 py-1.5 text-xs bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-50"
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
