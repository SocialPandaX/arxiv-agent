import type { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { sendMajorAlertEmail, sendWeeklyDigestEmail } from '@/lib/email'
import { capMajorItems, effectiveImportance } from '@/lib/grading'
import { deduplicateMajorNews, generateCombinedOverview } from '@/lib/llm'
import { acquireJobLock, buildWeeklyHealthSummary, recordJobHealth, releaseJobLock } from '@/lib/ops'
import { generateDigestImage } from '@/lib/providers/image'
import { getImageStorage } from '@/lib/providers/image-storage'
import { formatModelLabel } from '@/lib/providers/models'
import {
  buildGlobalImageConfig,
  buildScenarioTextConfig,
  getAppSettings,
  getBeijingDateParts,
  getBeijingDayStartUtc,
} from '@/lib/settings'
import type { DigestHighlightItem, DigestSnapshot } from '@/types'

const LOCK_KEY = 'digest_notify_lock'
const LOCK_STALE_MS = 10 * 60 * 1000
const TOTAL_JOB_BUDGET_MS = 280 * 1000
const DEDUP_WINDOW_MS = 72 * 60 * 60 * 1000

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
}

function mapNewsToHighlight(
  item: {
    id: string
    title: string
    summary: string
    category: string
    url: string
    publishedAt: Date
    aiImportance: string
    importanceOverride: string | null
    importanceRule: string | null
    importanceReason: string | null
    suppressedReason: string | null
    source: { name: string }
  },
  suppressedOverride?: string
): DigestHighlightItem {
  return {
    kind: 'news',
    id: item.id,
    title: item.title,
    summary: item.summary,
    sourceLabel: item.source.name,
    category: item.category,
    url: item.url,
    publishedAt: item.publishedAt.toISOString(),
    importance: effectiveImportance(item),
    rule: item.importanceRule,
    reason: item.importanceReason,
    suppressedReason: suppressedOverride ?? item.suppressedReason,
  }
}

function mapPaperToHighlight(paper: {
  id: string
  arxivId: string
  title: string
  authors: string
  summary: string
  summaryZh: string | null
  publishedAt: Date
  categories: string
  aiImportance: string
  importanceOverride: string | null
  importanceRule: string | null
  importanceReason: string | null
}): DigestHighlightItem {
  const shortAuthors = paper.authors.split(',').slice(0, 3).join(', ')
  return {
    kind: 'paper',
    id: paper.id,
    arxivId: paper.arxivId,
    title: paper.title,
    summary: paper.summaryZh || paper.summary.slice(0, 260),
    sourceLabel: `${shortAuthors}${paper.categories ? ` (${paper.categories.split(',')[0].trim()})` : ''}`,
    url: `https://arxiv.org/abs/${paper.arxivId}`,
    publishedAt: paper.publishedAt.toISOString(),
    importance: effectiveImportance(paper),
    rule: paper.importanceRule,
    reason: paper.importanceReason,
  }
}

export interface PeriodDigestOptions {
  type: 'weekly' | 'custom'
  periodStart: Date
  periodEnd: Date
  sendEmail: boolean
  deadlineAt?: number
}

/** 生成周末周报或网页端“一键总结近 N 天”补课简报并持久化到 Digest 表。 */
export async function generatePeriodDigest(options: PeriodDigestOptions) {
  const settings = await getAppSettings()
  const [newsRows, paperRows] = await Promise.all([
    prisma.newsItem.findMany({
      where: { publishedAt: { gte: options.periodStart, lte: options.periodEnd } },
      include: { source: { select: { name: true } } },
      orderBy: { publishedAt: 'desc' },
      take: 300,
    }),
    prisma.paper.findMany({
      where: { publishedAt: { gte: options.periodStart, lte: options.periodEnd } },
      orderBy: { publishedAt: 'desc' },
      take: 300,
    }),
  ])

  const allNews = newsRows.map((row) => mapNewsToHighlight(row))
  const allPapers = paperRows.map((row) => mapPaperToHighlight(row))
  const combined = [...allNews, ...allPapers]

  const majorItems = combined.filter((i) => i.importance === 'major')
  const notableItems = combined.filter((i) => i.importance === 'notable')
  const normalItems = combined.filter((i) => i.importance === 'normal')

  const fallbackNormalUsed = majorItems.length === 0 && notableItems.length === 0 && normalItems.length > 0
  const secondaryItems = fallbackNormalUsed ? normalItems.slice(0, 15) : notableItems
  const overviewInput = [...majorItems, ...secondaryItems]

  const startLabel = getBeijingDateParts(options.periodStart).shortDate
  const endLabel = getBeijingDateParts(options.periodEnd).shortDate
  const rangeLabel = `${startLabel}–${endLabel}`
  const title =
    options.type === 'weekly'
      ? `周报汇总 ${rangeLabel}`
      : `阶段补课简报 ${rangeLabel}`

  const healthSummary =
    options.type === 'weekly'
      ? await buildWeeklyHealthSummary(options.periodStart, options.periodEnd)
      : undefined

  const { overview, modelLabel } = await generateCombinedOverview(
    options.type,
    overviewInput,
    {
      newsTotal: allNews.length,
      papersTotal: allPapers.length,
      majorTotal: majorItems.length,
      notableTotal: notableItems.length,
    },
    settings,
    rangeLabel,
    options.deadlineAt
  )

  const imageConfig = buildGlobalImageConfig(settings)
  const textConfig = buildScenarioTextConfig('digest', settings)
  const image =
    options.type === 'weekly' && options.sendEmail && overviewInput.length > 0
      ? await generateDigestImage(overviewInput, textConfig, imageConfig, {
          alt: `Paperboy 周报插画 (${rangeLabel})`,
          deadlineAt: options.deadlineAt,
          minBudgetMs: 25_000,
        })
      : undefined

  const snapshot: DigestSnapshot = {
    counts: {
      newsTotal: allNews.length,
      newsMajor: allNews.filter((i) => i.importance === 'major').length,
      newsNotable: allNews.filter((i) => i.importance === 'notable').length,
      papersTotal: allPapers.length,
      papersMajor: allPapers.filter((i) => i.importance === 'major').length,
      papersNotable: allPapers.filter((i) => i.importance === 'notable').length,
      suppressedMajorNews: 0,
      emailMajorShown: majorItems.length,
      emailMajorOverflow: 0,
    },
    majorItems,
    notableItems: secondaryItems.slice(0, 40),
    normalItems: fallbackNormalUsed ? [] : normalItems.slice(0, 30),
    fallbackNormalUsed,
    healthSummary,
    models: {
      summaryModel: modelLabel,
      imageModel: image ? formatModelLabel(imageConfig) : '未生成',
    },
  }

  const digest = await prisma.digest.create({
    data: {
      type: options.type,
      title,
      periodStart: options.periodStart,
      periodEnd: options.periodEnd,
      overview,
      contentJson: toJsonValue(snapshot),
      hadImage: Boolean(image),
    },
  })

  if (image) {
    await getImageStorage().save(digest.id, image)
  }

  let emailSent = false
  if (options.type === 'weekly' && options.sendEmail) {
    emailSent = await sendWeeklyDigestEmail({
      rangeLabel,
      digestId: digest.id,
      overview,
      majorItems,
      notableItems: secondaryItems,
      fallbackNormalUsed,
      counts: { newsTotal: allNews.length, papersTotal: allPapers.length },
      healthSummary: healthSummary || '',
      image,
      modelInfo: snapshot.models,
    })

    if (emailSent) {
      await prisma.digest.update({
        where: { id: digest.id },
        data: { emailSent: true, emailSentAt: new Date() },
      })
    }
  }

  if (options.type === 'weekly') {
    await prisma.taskLog.create({
      data: {
        taskType: 'weekly-digest',
        status: 'success',
        message: `生成周报 ${rangeLabel}（资讯 ${allNews.length} / 论文 ${allPapers.length} / 重大 ${majorItems.length}），邮件${emailSent ? '已发送' : '未发送'}`,
        meta: toJsonValue({ digestId: digest.id, emailSent, hadImage: Boolean(image) }),
      },
    })
  }

  return { digest: { ...digest, emailSent }, snapshot, emailSent }
}

export interface DigestRunResult {
  status: number
  body: Record<string, unknown>
}

/**
 * 每日 20:30 综合汇总与告警：
 * 1. 按 digestedAt IS NULL 游标拾取尚未归入简报的新增资讯和论文；
 * 2. 若有新增，创建并保存每日 Digest（无新增则静默跳过，不生成空简报）；
 * 3. 对未告警过的 major 资讯做 72 小时同类去重，合并未告警 major 论文；
 * 4. 仅当通过去重的 major > 0 时尝试生图并发送 1 封 [Paperboy 重大] 合并邮件；
 * 5. 若命中配置的周报星期（默认周日）且今日尚未发过周报，或显式 forceWeekly，则生成并发送周报。
 */
export async function runDailyDigestAndNotify(options?: {
  forceWeekly?: boolean
  skipWeekly?: boolean
  sendEmail?: boolean
}): Promise<DigestRunResult> {
  if (!(await acquireJobLock(LOCK_KEY, LOCK_STALE_MS))) {
    return {
      status: 409,
      body: { success: false, skipped: true, message: 'Another digest-and-notify run is in progress' },
    }
  }

  const startedAt = Date.now()
  const deadlineAt = startedAt + TOTAL_JOB_BUDGET_MS
  const now = new Date(startedAt)
  const shouldSendEmail = options?.sendEmail !== false

  try {
    const settings = await getAppSettings()
    const beijing = getBeijingDateParts(now)
    let dailyDigestId: string | null = null
    let dailyEmailSent = false
    let dailyMajorAlerted = 0
    let suppressedCount = 0
    let newsCount = 0
    let paperCount = 0

    if (!options?.forceWeekly) {
      const [pendingNews, pendingPapers] = await Promise.all([
        prisma.newsItem.findMany({
          where: { digestedAt: null },
          include: { source: { select: { name: true } } },
          orderBy: { publishedAt: 'desc' },
        }),
        prisma.paper.findMany({
          where: { digestedAt: null },
          orderBy: { publishedAt: 'desc' },
        }),
      ])

      newsCount = pendingNews.length
      paperCount = pendingPapers.length

      if (newsCount > 0 || paperCount > 0) {
        const majorNewsCandidates = pendingNews.filter(
          (item) => effectiveImportance(item) === 'major' && !item.alertedAt
        )

        const recentAlerted =
          majorNewsCandidates.length > 0
            ? await prisma.newsItem.findMany({
                where: {
                  alertedAt: { gte: new Date(startedAt - DEDUP_WINDOW_MS) },
                },
                select: {
                  id: true,
                  title: true,
                  summary: true,
                  eventFingerprint: true,
                  alertedAt: true,
                },
                orderBy: { alertedAt: 'desc' },
                take: 40,
              })
            : []

        const suppressedMap = await deduplicateMajorNews(
          majorNewsCandidates.map((n) => ({
            id: n.id,
            title: n.title,
            summary: n.summary,
            eventFingerprint: n.eventFingerprint,
          })),
          recentAlerted,
          settings,
          deadlineAt
        )
        suppressedCount = suppressedMap.size

        if (suppressedMap.size > 0) {
          await Promise.all(
            Array.from(suppressedMap.entries()).map(([id, reason]) =>
              prisma.newsItem.update({
                where: { id },
                data: { suppressedReason: reason },
              })
            )
          )
        }

        const mappedNews = pendingNews.map((n) => mapNewsToHighlight(n, suppressedMap.get(n.id)))
        const mappedPapers = pendingPapers.map((p) => mapPaperToHighlight(p))
        const allItems = [...mappedNews, ...mappedPapers]

        const allMajorItems = allItems.filter((i) => i.importance === 'major')
        const alertableMajorItems = [
          ...mappedNews.filter((n) => n.importance === 'major' && !suppressedMap.has(n.id)),
          ...mappedPapers.filter((p) => {
            const raw = pendingPapers.find((row) => row.id === p.id)
            return p.importance === 'major' && !raw?.alertedAt
          }),
        ]
        const notableItems = allItems.filter((i) => i.importance === 'notable')
        const { featured, overflowCount } = capMajorItems(alertableMajorItems, settings.majorEmailLimit)

        const timestamps = allItems.map((i) => Date.parse(i.publishedAt)).filter(Number.isFinite)
        const periodStart = timestamps.length > 0 ? new Date(Math.min(...timestamps)) : getBeijingDayStartUtc(now)

        const overviewSource =
          allMajorItems.length + notableItems.length > 0
            ? [...allMajorItems, ...notableItems]
            : allItems.slice(0, 20)

        const { overview, modelLabel } = await generateCombinedOverview(
          'daily',
          overviewSource,
          {
            newsTotal: newsCount,
            papersTotal: paperCount,
            majorTotal: allMajorItems.length,
            notableTotal: notableItems.length,
          },
          settings,
          beijing.isoDate,
          deadlineAt
        )

        const imageConfig = buildGlobalImageConfig(settings)
        const textConfig = buildScenarioTextConfig('digest', settings)
        const image =
          shouldSendEmail && featured.length > 0
            ? await generateDigestImage(featured, textConfig, imageConfig, {
                alt: `Paperboy 重大动态插画 (${beijing.isoDate})`,
                deadlineAt,
                minBudgetMs: 25_000,
              })
            : undefined

        const snapshot: DigestSnapshot = {
          counts: {
            newsTotal: newsCount,
            newsMajor: mappedNews.filter((i) => i.importance === 'major').length,
            newsNotable: mappedNews.filter((i) => i.importance === 'notable').length,
            papersTotal: paperCount,
            papersMajor: mappedPapers.filter((i) => i.importance === 'major').length,
            papersNotable: mappedPapers.filter((i) => i.importance === 'notable').length,
            suppressedMajorNews: suppressedCount,
            emailMajorShown: shouldSendEmail ? featured.length : 0,
            emailMajorOverflow: shouldSendEmail ? overflowCount : 0,
          },
          majorItems: allMajorItems,
          notableItems,
          models: {
            summaryModel: modelLabel,
            imageModel: image ? formatModelLabel(imageConfig) : '未生成',
          },
        }

        const digest = await prisma.$transaction(async (tx) => {
          const created = await tx.digest.create({
            data: {
              type: 'daily',
              title: `每日综合简报 ${beijing.isoDate}`,
              periodStart,
              periodEnd: now,
              overview,
              contentJson: toJsonValue(snapshot),
              hadImage: Boolean(image),
            },
          })
          if (pendingNews.length > 0) {
            await tx.newsItem.updateMany({
              where: { id: { in: pendingNews.map((n) => n.id) } },
              data: { digestedAt: now, digestId: created.id },
            })
          }
          if (pendingPapers.length > 0) {
            await tx.paper.updateMany({
              where: { id: { in: pendingPapers.map((p) => p.id) } },
              data: { digestedAt: now, digestId: created.id },
            })
          }
          return created
        })

        dailyDigestId = digest.id
        if (image) {
          await getImageStorage().save(digest.id, image)
        }

        if (shouldSendEmail && featured.length > 0) {
          const alertedNewsIds = alertableMajorItems.filter((i) => i.kind === 'news').map((i) => i.id)
          const alertedPaperIds = alertableMajorItems.filter((i) => i.kind === 'paper').map((i) => i.id)
          const featuredNewsCount = featured.filter((i) => i.kind === 'news').length
          const featuredPaperCount = featured.filter((i) => i.kind === 'paper').length

          dailyEmailSent = await sendMajorAlertEmail({
            dateLabel: beijing.isoDate,
            digestId: digest.id,
            overview,
            featuredMajor: featured,
            overflowCount,
            otherNewsCount: Math.max(0, newsCount - featuredNewsCount),
            otherPapersCount: Math.max(0, paperCount - featuredPaperCount),
            notableCount: notableItems.length,
            image,
            modelInfo: snapshot.models,
          })

          if (dailyEmailSent) {
            dailyMajorAlerted = alertableMajorItems.length
            const sentAt = new Date()
            await prisma.$transaction([
              prisma.digest.update({
                where: { id: digest.id },
                data: { emailSent: true, emailSentAt: sentAt },
              }),
              ...(alertedNewsIds.length > 0
                ? [
                    prisma.newsItem.updateMany({
                      where: { id: { in: alertedNewsIds } },
                      data: { alertedAt: sentAt },
                    }),
                  ]
                : []),
              ...(alertedPaperIds.length > 0
                ? [
                    prisma.paper.updateMany({
                      where: { id: { in: alertedPaperIds } },
                      data: { alertedAt: sentAt },
                    }),
                    prisma.paper.updateMany({
                      where: { id: { in: alertedPaperIds }, status: 'summarized' },
                      data: { status: 'notified' },
                    }),
                  ]
                : []),
            ])
          }
        }
      }
    }

    // 判断是否需要生成并发送周报
    let weeklyDigestId: string | null = null
    let weeklyEmailSent = false
    const dayStartUtc = getBeijingDayStartUtc(now)
    const shouldRunWeekly =
      options?.forceWeekly ||
      (!options?.skipWeekly &&
        settings.weeklyDigestEnabled &&
        beijing.weekday === settings.weeklyDigestDay)

    if (shouldRunWeekly) {
      const existingWeeklyToday = options?.forceWeekly
        ? null
        : await prisma.digest.findFirst({
            where: { type: 'weekly', createdAt: { gte: dayStartUtc } },
            select: { id: true },
          })

      if (!existingWeeklyToday) {
        const weekStart = new Date(startedAt - 7 * 24 * 60 * 60 * 1000)
        const weekly = await generatePeriodDigest({
          type: 'weekly',
          periodStart: weekStart,
          periodEnd: now,
          sendEmail: shouldSendEmail,
          deadlineAt,
        })
        weeklyDigestId = weekly.digest.id
        weeklyEmailSent = weekly.emailSent
      }
    }

    const summaryMsg = options?.forceWeekly
      ? `手动周报完成（邮件${weeklyEmailSent ? '已发送' : '未发送'}）`
      : newsCount === 0 && paperCount === 0
        ? `无待归档新增内容，跳过空简报${weeklyDigestId ? `；周报已生成（邮件${weeklyEmailSent ? '已发送' : '未发送'}）` : ''}`
        : `归档资讯 ${newsCount} 条、论文 ${paperCount} 篇；去重抑制 ${suppressedCount} 条；重大邮件${dailyEmailSent ? `已发送（${dailyMajorAlerted} 条）` : '未触发'}${weeklyDigestId ? `；周报已生成（邮件${weeklyEmailSent ? '已发送' : '未发送'}）` : ''}`

    await prisma.taskLog.create({
      data: {
        taskType: 'digest-and-notify',
        status: 'success',
        message: summaryMsg,
        meta: toJsonValue({
          newsCount,
          paperCount,
          suppressedCount,
          dailyDigestId,
          dailyEmailSent,
          dailyMajorAlerted,
          weeklyDigestId,
          weeklyEmailSent,
        }),
      },
    })

    await recordJobHealth('digest-and-notify', true)

    return {
      status: 200,
      body: {
        success: true,
        message: summaryMsg,
        newsCount,
        paperCount,
        suppressedCount,
        dailyDigestId,
        dailyEmailSent,
        dailyMajorAlerted,
        weeklyDigestId,
        weeklyEmailSent,
      },
    }
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    await prisma.taskLog.create({
      data: {
        taskType: 'digest-and-notify',
        status: 'failure',
        message,
      },
    })
    await recordJobHealth('digest-and-notify', false, message)
    return {
      status: 500,
      body: { success: false, error: message },
    }
  } finally {
    await releaseJobLock(LOCK_KEY)
  }
}
