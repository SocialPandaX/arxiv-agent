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
  major: 'bg-red-50 text-red-800 border-red-200/90',
  notable: 'bg-sky-50 text-sky-800 border-sky-200/90',
  normal: 'bg-stone-100 text-stone-600 border-stone-200/90',
}

export function resolveUiImportance(ai: string, override?: string | null): UiImportance {
  const val = (override || ai || 'normal').toLowerCase()
  if (val === 'major' || val === 'notable') return val
  return 'normal'
}

/** 清洗旧版数据库记录中可能残留的中点分隔符，保证展示层完全无中点。 */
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
        className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold tracking-wide rounded-md border ${STYLES[level]}`}
        title={
          isOverridden
            ? `已人工纠正（AI 原判：${LABELS[resolveUiImportance(aiImportance)]}）`
            : 'AI 判定'
        }
      >
        {LABELS[level]}
      </span>
      {isOverridden && (
        <span className="px-1.5 py-0.5 text-[10px] font-medium rounded-md bg-amber-50 text-amber-800 border border-amber-200/80">
          已纠偏
        </span>
      )}
      {level === 'major' && rule && !isOverridden && (
        <span className="px-1.5 py-0.5 text-[10px] font-mono font-medium rounded-md bg-amber-50 text-amber-900 border border-amber-200/80">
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
        className={`p-1.5 rounded-lg border text-xs transition-colors disabled:opacity-50 ${
          isRead
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
            : 'bg-white border-stone-200 text-stone-400 hover:bg-stone-100 hover:text-stone-800'
        }`}
      >
        {isRead ? <Check size={14} /> : <Circle size={14} />}
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onToggleStar}
        title={isStarred ? '取消收藏' : '收藏'}
        className={`p-1.5 rounded-lg border text-xs transition-colors disabled:opacity-50 ${
          isStarred
            ? 'bg-amber-50 border-amber-200 text-amber-600 hover:bg-amber-100'
            : 'bg-white border-stone-200 text-stone-400 hover:bg-stone-100 hover:text-amber-600'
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
        title="调整重要度并用于校准后续 AI 分级"
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-600 hover:bg-stone-100 hover:text-stone-950 transition-colors"
      >
        <SlidersHorizontal size={12} />
        调级
      </button>

      {open && (
        <div
          className="fixed inset-0 bg-stone-950/35 backdrop-blur-[1px] flex items-center justify-center z-50 p-4"
          onClick={() => !saving && setOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-stone-200 w-full max-w-sm p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-stone-900">调整重要度与 AI 纠偏</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-stone-400 hover:text-stone-700 p-1 rounded-lg hover:bg-stone-100"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-stone-500 leading-relaxed">
              AI 原始判定为 <strong className="text-stone-800">{LABELS[resolveUiImportance(aiImportance)]}</strong>。
              手动纠正后，系统会自动抽取近期纠偏样本作为后续分级参考。
            </p>

            <div className="grid grid-cols-4 gap-1.5">
              {(['auto', 'major', 'notable', 'normal'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setChoice(opt)}
                  className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors ${
                    choice === opt
                      ? 'bg-stone-900 text-[#faf8f4] border-stone-900'
                      : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  {opt === 'auto' ? '恢复 AI' : LABELS[opt]}
                </button>
              ))}
            </div>

            {choice !== 'auto' && (
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  纠偏备注（可选）
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={200}
                  placeholder="例如：只是小版本微调，不算重大发布"
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-stone-800"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => setOpen(false)}
                className="px-3.5 py-2 text-xs border border-stone-200 rounded-lg text-stone-700 hover:bg-stone-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSubmit}
                className="px-4 py-2 text-xs font-medium bg-stone-900 text-[#faf8f4] rounded-lg hover:bg-stone-800 disabled:opacity-50"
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
