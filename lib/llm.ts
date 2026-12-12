import prisma from './db'
import {
  type CalibrationExample,
  formatFewShotExamples,
  parseAllowedRules,
  parseDedupResponse,
  type ParsedNewsEvent,
  type ParsedPaperGrade,
  parsePaperGradeResponse,
  parseRssExtractResponse,
} from './grading'
import { fitUserPrompt, formatModelLabel } from './providers/models'
import { runTextModel } from './providers/text'
import { withRetry } from './rate-limit'
import type { ParsedRssItem } from './rss'
import {
  type AppSettings,
  buildScenarioTextConfig,
  buildSourceTextConfig,
  getAppSettings,
  loadPromptText,
  resolveEffectiveContextWindow,
} from './settings'
import type { DigestHighlightItem, RssSource } from '@/types'

const RECENT_CALIBRATION_LIMIT = 10

async function getRecentCalibrationExamples(
  kind: 'news' | 'paper',
  settings: AppSettings
): Promise<CalibrationExample[]> {
  if (!settings.fewShotCalibrationEnabled) return []
  if (kind === 'news') {
    const rows = await prisma.newsItem.findMany({
      where: { importanceOverride: { not: null } },
      orderBy: { overrideAt: 'desc' },
      take: RECENT_CALIBRATION_LIMIT,
      select: {
        title: true,
        summary: true,
        aiImportance: true,
        importanceOverride: true,
        overrideNote: true,
      },
    })
    return rows.map((r) => ({
      title: r.title,
      summary: r.summary,
      aiImportance: r.aiImportance,
      importanceOverride: r.importanceOverride || r.aiImportance,
      overrideNote: r.overrideNote,
    }))
  }

  const rows = await prisma.paper.findMany({
    where: { importanceOverride: { not: null } },
    orderBy: { overrideAt: 'desc' },
    take: RECENT_CALIBRATION_LIMIT,
    select: {
      title: true,
      summaryZh: true,
      summary: true,
      aiImportance: true,
      importanceOverride: true,
      overrideNote: true,
    },
  })
  return rows.map((r) => ({
    title: r.title,
    summary: r.summaryZh || r.summary,
    aiImportance: r.aiImportance,
    importanceOverride: r.importanceOverride || r.aiImportance,
    overrideNote: r.overrideNote,
  }))
}

export async function summarizeAbstract(
  title: string,
  authors: string,
  abstract: string,
  model?: string
): Promise<string> {
  const settings = await getAppSettings()
  const config = buildScenarioTextConfig('paper', settings, model)
  const systemPrompt = await loadPromptText('summarize-abstract')

  return withRetry(
    () =>
      runTextModel(
        config,
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `标题：${title}\n作者：${authors}\n摘要：${abstract}` },
        ],
        { temperature: 0.3 }
      ),
    { label: `LLM summarize (${title.slice(0, 30)})` }
  )
}

export interface PaperGradingContext {
  settings: AppSettings
  summarizePrompt: string
  rulesPrompt: string
  interestsPrompt: string
  fewShotBlock: string
}

export async function loadPaperGradingContext(): Promise<PaperGradingContext> {
  const settings = await getAppSettings()
  const [summarizePrompt, rulesPrompt, interestsPrompt, examples] = await Promise.all([
    loadPromptText('summarize-abstract'),
    loadPromptText('paper-major-rules'),
    loadPromptText('user-interests'),
    getRecentCalibrationExamples('paper', settings),
  ])
  return {
    settings,
    summarizePrompt,
    rulesPrompt,
    interestsPrompt,
    fewShotBlock: formatFewShotExamples(examples),
  }
}

export async function summarizeAndGradePaper(
  paper: { title: string; authors: string; abstract: string; categories?: string },
  ctx: PaperGradingContext,
  deadlineAt?: number
): Promise<ParsedPaperGrade> {
  const config = buildScenarioTextConfig('paper', ctx.settings)
  const allowedRules = parseAllowedRules(ctx.rulesPrompt)

  const systemPrompt = [
    ctx.summarizePrompt,
    '---',
    '除中文摘要外，请严格结合以下用户关注方向与白名单条款对该论文进行三级重要度分级（major / notable / normal）：',
    ctx.interestsPrompt,
    '',
    ctx.rulesPrompt,
    ctx.fewShotBlock ? `\n${ctx.fewShotBlock}` : '',
    '',
    '输出要求：严格只输出一个 JSON 对象，不要包含 Markdown 代码围栏或额外文字：',
    '{"summaryZh":"通俗中文摘要（遵守上方摘要要求，纯文本）","importance":"major|notable|normal","rule":"若为 major 必须填写命中的条款编号如 P1，否则留空字符串","reason":"一句话说明判定依据（30-80字）"}',
  ]
    .filter(Boolean)
    .join('\n')

  const userPrompt = [
    `标题：${paper.title}`,
    `作者：${paper.authors}`,
    paper.categories ? `分类：${paper.categories}` : '',
    `摘要：${paper.abstract}`,
  ]
    .filter(Boolean)
    .join('\n')

  const raw = await withRetry(
    () =>
      runTextModel(
        config,
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        { temperature: 0.2, deadlineAt }
      ),
    { label: `LLM paper-grade (${paper.title.slice(0, 30)})` }
  )

  return parsePaperGradeResponse(raw, allowedRules)
}

function buildRssUserPrompt(item: ParsedRssItem, template?: string | null): string {
  if (template?.trim()) {
    return template.replace(/\{\{(title|description|content)\}\}/g, (_match, key: 'title' | 'description' | 'content') => {
      return item[key] || ''
    })
  }
  return [
    `标题: ${item.title}`,
    item.pubDate ? `发布时间: ${item.pubDate.toISOString()}` : '',
    item.description && item.description !== item.content ? `简介: ${item.description}` : '',
    `内容:\n${item.content}`,
  ]
    .filter(Boolean)
    .join('\n')
}

export interface RssGradingContext {
  settings: AppSettings
  digestPrompt: string
  articlePrompt: string
  rulesPrompt: string
  interestsPrompt: string
  fewShotBlock: string
}

export async function loadRssGradingContext(): Promise<RssGradingContext> {
  const settings = await getAppSettings()
  const [digestPrompt, articlePrompt, rulesPrompt, interestsPrompt, examples] = await Promise.all([
    loadPromptText('rss-digest-extract'),
    loadPromptText('rss-article-extract'),
    loadPromptText('news-major-rules'),
    loadPromptText('user-interests'),
    getRecentCalibrationExamples('news', settings),
  ])
  return {
    settings,
    digestPrompt,
    articlePrompt,
    rulesPrompt,
    interestsPrompt,
    fewShotBlock: formatFewShotExamples(examples),
  }
}

export async function extractAndGradeRssEntry(
  item: ParsedRssItem,
  source: RssSource,
  ctx: RssGradingContext,
  deadlineAt?: number
): Promise<{ events: ParsedNewsEvent[]; truncated: boolean; modelUsed: string }> {
  const config = buildSourceTextConfig(source, ctx.settings)
  const basePrompt =
    source.systemPrompt?.trim() ||
    (source.mode === 'article' ? ctx.articlePrompt : ctx.digestPrompt)
  const allowedRules = parseAllowedRules(ctx.rulesPrompt)

  const systemPrompt = [
    basePrompt,
    '---',
    '请同时严格结合用户关注方向与以下重大白名单条款，为每条独立事件评定重要度（major / notable / normal）：',
    ctx.interestsPrompt,
    '',
    ctx.rulesPrompt,
    ctx.fewShotBlock ? `\n${ctx.fewShotBlock}` : '',
    '',
    '输出要求：严格只输出合法 JSON 对象（不要 Markdown 代码围栏、不要 HTML 标签、不要额外说明）：',
    '{"items":[{"title":"简短事实标题","category":"新模型/技术/应用|模型订阅/计划相关变化|其他新闻","summary":"简洁准确的中文事实摘要（保留型号、版本、价格、日期与适用范围）","url":"原文链接（没有则留空字符串）","eventFingerprint":"简洁稳定的英文小写短横线事件标识，如 openai-gpt6-release","importance":"major|notable|normal","rule":"若为 major 必须填命中条款编号如 N1，否则留空字符串","reason":"一句话说明判定依据"}]}',
  ]
    .filter(Boolean)
    .join('\n')

  const fullUserPrompt = buildRssUserPrompt(item, source.userPromptTemplate)
  const contextWindow = resolveEffectiveContextWindow(source.aiContextWindow, ctx.settings)
  const outputTokens = config.maxTokens ?? 8192
  let userPrompt = fullUserPrompt
  let truncated = false

  if (contextWindow !== undefined) {
    const fitted = fitUserPrompt(systemPrompt, fullUserPrompt, contextWindow, outputTokens)
    userPrompt = fitted.text
    truncated = fitted.truncated
    console.log('[RSS AI] Input budget', {
      source: source.name,
      contextWindow,
      outputTokens,
      originalChars: fullUserPrompt.length,
      sentChars: userPrompt.length,
      truncated,
    })
  }

  const raw = await withRetry(
    () =>
      runTextModel(
        config,
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        { maxTokens: outputTokens, temperature: config.temperature ?? 0.2, deadlineAt }
      ),
    { label: `LLM rss-extract (${source.name})` }
  )

  const events = parseRssExtractResponse(raw, allowedRules, item.link)
  return {
    events,
    truncated,
    modelUsed: formatModelLabel(config),
  }
}

/**
 * 72 小时同类重大新闻去重：先做 fingerprint 精确匹配，再用轻量 LLM 复核语义重复事件。
 */
export async function deduplicateMajorNews(
  candidates: Array<{ id: string; title: string; summary: string; eventFingerprint: string | null }>,
  recentAlerted: Array<{ id: string; title: string; summary: string; eventFingerprint: string | null; alertedAt: Date | null }>,
  settings: AppSettings,
  deadlineAt?: number
): Promise<Map<string, string>> {
  const suppressed = new Map<string, string>()
  if (candidates.length === 0 || recentAlerted.length === 0) return suppressed

  const alertedFingerprints = new Map<string, string>()
  for (const prev of recentAlerted) {
    if (prev.eventFingerprint) {
      alertedFingerprints.set(prev.eventFingerprint.toLowerCase(), prev.title)
    }
  }

  const remaining: typeof candidates = []
  for (const cand of candidates) {
    const fp = cand.eventFingerprint?.toLowerCase()
    if (fp && alertedFingerprints.has(fp)) {
      suppressed.set(cand.id, `与近 72 小时已告警事件重复：${alertedFingerprints.get(fp)}`)
    } else {
      remaining.push(cand)
    }
  }

  if (remaining.length === 0) return suppressed

  try {
    const config = buildScenarioTextConfig('digest', settings)
    const prevBlock = recentAlerted
      .slice(0, 30)
      .map((p, i) => `${i + 1}. ${p.title}：${p.summary.slice(0, 140)}`)
      .join('\n')
    const candBlock = remaining
      .map((c) => `- id=${c.id} | 标题：${c.title} | 摘要：${c.summary.slice(0, 180)}`)
      .join('\n')

    const raw = await runTextModel(
      config,
      [
        {
          role: 'system',
          content: [
            '你是新闻告警去重审核员。判断「今日候选重大事件」是否与「近 72 小时已发送告警的事件」属于同一事件的重复报道或无实质新增进展的跟进。',
            '仅当属于同一事件且没有出现实质性进展逆转或从传闻变为正式发布时，才标记 isDuplicate=true。',
            '严格只输出 JSON：{"duplicates":[{"id":"候选id","isDuplicate":true,"reason":"简短说明与哪条已告警事件重复"}]}；若无重复返回 {"duplicates":[]}。',
          ].join('\n'),
        },
        {
          role: 'user',
          content: `近 72 小时已告警事件：\n${prevBlock}\n\n今日候选重大事件：\n${candBlock}`,
        },
      ],
      { temperature: 0.1, maxTokens: 1200, timeoutMs: 30_000, deadlineAt }
    )

    const llmSuppressed = parseDedupResponse(raw, new Set(remaining.map((c) => c.id)))
    for (const [id, reason] of llmSuppressed.entries()) {
      suppressed.set(id, reason)
    }
  } catch (err) {
    console.warn('[Digest] LLM 72h dedup check failed; keeping remaining major candidates.', err)
  }

  return suppressed
}

export async function generateCombinedOverview(
  kind: 'daily' | 'weekly' | 'custom',
  items: DigestHighlightItem[],
  counts: { newsTotal: number; papersTotal: number; majorTotal: number; notableTotal: number },
  settings: AppSettings,
  rangeLabel: string,
  deadlineAt?: number
): Promise<{ overview: string; modelLabel: string }> {
  const config = buildScenarioTextConfig('digest', settings)
  const modelLabel = formatModelLabel(config)
  if (items.length === 0) {
    return { overview: `${rangeLabel}共收录 ${counts.newsTotal} 条资讯、${counts.papersTotal} 篇论文。`, modelLabel }
  }

  const promptName = kind === 'daily' ? 'daily-summary' : 'weekly-summary'
  const systemPrompt = await loadPromptText(promptName)
  const body = items
    .slice(0, 35)
    .map((item, i) => {
      const tag = item.kind === 'paper' ? '论文' : item.category || '资讯'
      return `${i + 1}. [${item.importance}][${tag}] ${item.title}：${item.summary.slice(0, 180)}`
    })
    .join('\n')

  try {
    const overview = await withRetry(
      () =>
        runTextModel(
          config,
          [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: `时间范围：${rangeLabel}\n统计：资讯 ${counts.newsTotal} 条，论文 ${counts.papersTotal} 篇，重大 ${counts.majorTotal} 条，值得关注 ${counts.notableTotal} 条。\n\n条目清单：\n${body}`,
            },
          ],
          { temperature: 0.3, maxTokens: 900, deadlineAt }
        ),
      { label: `LLM ${kind}-overview` }
    )
    return { overview: overview.trim(), modelLabel }
  } catch (err) {
    console.error(`[LLM] Failed to generate ${kind} overview:`, err)
    return {
      overview: `${rangeLabel}共收录 ${counts.newsTotal} 条资讯与 ${counts.papersTotal} 篇论文，其中重大 ${counts.majorTotal} 条、值得关注 ${counts.notableTotal} 条。`,
      modelLabel,
    }
  }
}

export async function analyzeFullPaper(
  title: string,
  text: string,
  model?: string
): Promise<string> {
  const settings = await getAppSettings()
  const config = buildScenarioTextConfig('analysis', settings, model)
  const systemPrompt = await loadPromptText('analyze-paper')
  const maxChars = 15000
  const truncated = text.slice(0, maxChars)

  return withRetry(
    () =>
      runTextModel(
        config,
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `标题：${title}\n\n论文内容：\n${truncated}` },
        ],
        { temperature: 0.3 }
      ),
    { label: `LLM analyze (${title.slice(0, 30)})` }
  )
}
