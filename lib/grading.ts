export type ImportanceLevel = 'major' | 'notable' | 'normal'

export interface AllowedRule {
  code: string
  label: string
  hasExplicitCode: boolean
}

export interface GradeResult {
  importance: ImportanceLevel
  rule: string | null
  reason: string | null
  downgradedFromMajor: boolean
}

export interface ParsedPaperGrade extends GradeResult {
  summaryZh: string
}

export interface ParsedNewsEvent extends GradeResult {
  title: string
  category: string
  summary: string
  url: string
  eventFingerprint: string
}

export interface CalibrationExample {
  title: string
  summary: string
  aiImportance: string
  importanceOverride: string
  overrideNote?: string | null
}

const IMPORTANCE_RANK: Record<ImportanceLevel, number> = {
  major: 0,
  notable: 1,
  normal: 2,
}

export function normalizeImportance(value: unknown, fallback: ImportanceLevel = 'normal'): ImportanceLevel {
  if (typeof value !== 'string') return fallback
  const lower = value.trim().toLowerCase()
  if (lower === 'major' || lower === 'breaking' || lower === 'must_read') return 'major'
  if (lower === 'notable' || lower === 'worth_skim') return 'notable'
  if (lower === 'normal' || lower === 'routine' || lower === 'archive') return 'normal'
  return fallback
}

export function effectiveImportance(item: {
  aiImportance: string
  importanceOverride?: string | null
}): ImportanceLevel {
  return normalizeImportance(item.importanceOverride || item.aiImportance, 'normal')
}

export function compareImportance(a: ImportanceLevel, b: ImportanceLevel): number {
  return IMPORTANCE_RANK[a] - IMPORTANCE_RANK[b]
}

export function safeHttpUrl(raw: unknown, fallback = ''): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed) {
      try {
        const parsed = new URL(trimmed)
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          return parsed.toString()
        }
      } catch {
        // fall through
      }
    }
  }
  return fallback
}

export function normalizeFingerprint(raw: unknown, title: string): string {
  const source = typeof raw === 'string' && raw.trim() ? raw.trim() : title
  return source
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

/**
 * 解析白名单规则文本中的条目。
 * 支持 `- N1: 描述`、`P2：描述`、`1. 描述` 以及普通无编号项目符号 `- 描述`。
 */
export function parseAllowedRules(rulesText: string): AllowedRule[] {
  const rules: AllowedRule[] = []
  for (const rawLine of rulesText.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const coded = /^(?:[-*•]\s*)?([A-Za-z]\d{1,2})\s*[:：.)]\s*(.+)$/.exec(line)
    if (coded) {
      rules.push({
        code: coded[1].toUpperCase(),
        label: coded[2].trim(),
        hasExplicitCode: true,
      })
      continue
    }
    const bullet = /^[-*•]\s+(.+)$/.exec(line)
    if (bullet && bullet[1].trim().length >= 4) {
      const label = bullet[1].trim()
      rules.push({
        code: label.slice(0, 32),
        label,
        hasExplicitCode: false,
      })
    }
  }
  return rules
}

function matchAllowedRule(rawRule: string, allowedRules: AllowedRule[]): AllowedRule | undefined {
  const trimmed = rawRule.trim()
  if (!trimmed) return undefined
  const upper = trimmed.toUpperCase()

  for (const rule of allowedRules) {
    if (rule.hasExplicitCode) {
      const code = rule.code
      const codeRegex = new RegExp(`(^|[^A-Z0-9])${code}([^A-Z0-9]|$)`)
      if (upper === code || codeRegex.test(upper)) {
        return rule
      }
    }
    const labelNorm = rule.label.toLowerCase()
    const inputNorm = trimmed.toLowerCase()
    if (inputNorm.length >= 4 && (labelNorm.includes(inputNorm) || inputNorm.includes(labelNorm.slice(0, 12)))) {
      return rule
    }
  }
  return undefined
}

/** 强制白名单门禁：标为 major 但未命中明确条款或缺少理由时自动降级为 notable。 */
export function enforceStrictWhitelist(
  input: { importance: unknown; rule?: unknown; reason?: unknown },
  allowedRules: AllowedRule[]
): GradeResult {
  const importance = normalizeImportance(input.importance, 'normal')
  const rawRule = typeof input.rule === 'string' ? input.rule.trim().slice(0, 120) : ''
  const rawReason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 300) : ''

  if (importance !== 'major') {
    return {
      importance,
      rule: rawRule || null,
      reason: rawReason || null,
      downgradedFromMajor: false,
    }
  }

  if (!rawRule || !rawReason) {
    return {
      importance: 'notable',
      rule: null,
      reason: rawReason ? `${rawReason}（未给出明确白名单条款，已自动降级）` : '未提供白名单条款或理由，已自动降级',
      downgradedFromMajor: true,
    }
  }

  if (allowedRules.length === 0) {
    return {
      importance: 'major',
      rule: rawRule,
      reason: rawReason,
      downgradedFromMajor: false,
    }
  }

  const matched = matchAllowedRule(rawRule, allowedRules)
  if (!matched) {
    return {
      importance: 'notable',
      rule: null,
      reason: `${rawReason}（条款「${rawRule}」不在白名单中，已自动降级）`,
      downgradedFromMajor: true,
    }
  }

  return {
    importance: 'major',
    rule: matched.hasExplicitCode ? matched.code : matched.label.slice(0, 48),
    reason: rawReason,
    downgradedFromMajor: false,
  }
}

function extractBalancedJson(input: string): string | null {
  const startObj = input.indexOf('{')
  const startArr = input.indexOf('[')
  const candidates = [startObj, startArr].filter((idx) => idx >= 0)
  if (candidates.length === 0) return null
  const start = Math.min(...candidates)
  const stack: string[] = []
  let inString = false
  let escaped = false

  for (let i = start; i < input.length; i++) {
    const ch = input[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
    } else if (ch === '{') {
      stack.push('}')
    } else if (ch === '[') {
      stack.push(']')
    } else if (ch === '}' || ch === ']') {
      const expected = stack.pop()
      if (ch !== expected) return null
      if (stack.length === 0) {
        return input.slice(start, i + 1)
      }
    }
  }
  return null
}

export function parseJsonFromLlm(rawText: string): unknown {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(withoutThink)
  const candidate = (fenceMatch ? fenceMatch[1] : withoutThink).trim()

  try {
    return JSON.parse(candidate)
  } catch {
    const balanced = extractBalancedJson(candidate)
    if (balanced) {
      return JSON.parse(balanced)
    }
    throw new Error('LLM output does not contain valid JSON')
  }
}

export function parsePaperGradeResponse(
  rawText: string,
  allowedRules: AllowedRule[]
): ParsedPaperGrade {
  try {
    const parsed = parseJsonFromLlm(rawText)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>
      const summaryZh =
        typeof obj.summaryZh === 'string'
          ? obj.summaryZh.trim()
          : typeof obj.summary === 'string'
            ? obj.summary.trim()
            : ''
      if (summaryZh) {
        const grade = enforceStrictWhitelist(
          {
            importance: obj.importance,
            rule: obj.rule ?? obj.matchedRule,
            reason: obj.reason,
          },
          allowedRules
        )
        return { summaryZh, ...grade }
      }
    }
  } catch {
    // 模型偶发未按 JSON 返回时降级保留纯文本摘要并归为 normal，避免整篇丢失。
  }

  const plain = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  if (!plain) {
    throw new Error('Empty paper summary response')
  }
  return {
    summaryZh: plain.slice(0, 1200),
    importance: 'normal',
    rule: null,
    reason: '模型未返回结构化分级，默认归档为常规',
    downgradedFromMajor: false,
  }
}

export function parseRssExtractResponse(
  rawText: string,
  allowedRules: AllowedRule[],
  fallbackUrl: string
): ParsedNewsEvent[] {
  const parsed = parseJsonFromLlm(rawText)
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
      ? ((parsed as { items: unknown[] }).items)
      : null

  if (!list) {
    throw new Error('RSS extraction JSON must be an array or { items: [...] }')
  }

  const events: ParsedNewsEvent[] = []
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue
    const obj = entry as Record<string, unknown>
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 200) : ''
    const summary = typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 1200) : ''
    if (!title || !summary) continue

    const categoryRaw = typeof obj.category === 'string' ? obj.category.trim().slice(0, 60) : ''
    const category = categoryRaw || '其他新闻'
    const url = safeHttpUrl(obj.url, fallbackUrl) || fallbackUrl
    const eventFingerprint = normalizeFingerprint(obj.eventFingerprint ?? obj.fingerprint, title)
    const grade = enforceStrictWhitelist(
      {
        importance: obj.importance,
        rule: obj.rule ?? obj.matchedRule,
        reason: obj.reason,
      },
      allowedRules
    )

    events.push({
      title,
      category,
      summary,
      url,
      eventFingerprint,
      ...grade,
    })
  }
  return events
}

export function parseDedupResponse(
  rawText: string,
  validCandidateIds: Set<string>
): Map<string, string> {
  const suppressed = new Map<string, string>()
  try {
    const parsed = parseJsonFromLlm(rawText)
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { duplicates?: unknown }).duplicates)
        ? ((parsed as { duplicates: unknown[] }).duplicates)
        : []

    for (const row of list) {
      if (!row || typeof row !== 'object') continue
      const obj = row as Record<string, unknown>
      const id = typeof obj.id === 'string' ? obj.id.trim() : ''
      if (!id || !validCandidateIds.has(id)) continue
      const isDuplicate = obj.isDuplicate === undefined ? true : Boolean(obj.isDuplicate)
      if (!isDuplicate) continue
      const reason =
        typeof obj.reason === 'string' && obj.reason.trim()
          ? obj.reason.trim().slice(0, 200)
          : '与近 72 小时已告警事件重复'
      suppressed.set(id, reason)
    }
  } catch {
    // 复核解析失败时宁可保留告警，避免误吞真正重大事件
  }
  return suppressed
}

export function formatFewShotExamples(examples: CalibrationExample[]): string {
  if (examples.length === 0) return ''
  const lines = examples.slice(0, 10).map((ex, i) => {
    const snippet = ex.summary.replace(/\s+/g, ' ').trim().slice(0, 140)
    const note = ex.overrideNote?.trim() ? `；用户备注：${ex.overrideNote.trim().slice(0, 120)}` : ''
    return `${i + 1}. 标题：${ex.title}\n   摘要：${snippet}\n   AI 原判：${ex.aiImportance} → 用户纠正为：${ex.importanceOverride}${note}`
  })
  return `以下是用户近期手动纠正的重要度示例（请参考用户真实偏好校准标准）：\n${lines.join('\n')}`
}

export function capMajorItems<T>(
  items: T[],
  limit: number
): { featured: T[]; overflowCount: number } {
  const safeLimit = Math.max(1, limit)
  return {
    featured: items.slice(0, safeLimit),
    overflowCount: Math.max(0, items.length - safeLimit),
  }
}
