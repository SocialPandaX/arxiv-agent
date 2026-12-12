import type { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { extractAndGradeRssEntry, loadRssGradingContext } from '@/lib/llm'
import { acquireJobLock, recordJobHealth, releaseJobLock } from '@/lib/ops'
import { fetchRssFeed, filterRecentRssItems } from '@/lib/rss'
import { ensureDefaultRssSources } from '@/lib/settings'

const LOCK_KEY = 'rss_check_lock'
const LOCK_STALE_MS = 10 * 60 * 1000
const TOTAL_JOB_BUDGET_MS = 280 * 1000
const MAX_STORED_RAW_CHARS = 80_000

interface SourceRunResult {
  sourceId: string
  sourceName: string
  status: 'success' | 'failure'
  entriesCreated: number
  eventsCreated: number
  major: number
  notable: number
  truncatedEntries: number
  error?: string
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
}

export interface RssCheckRunResult {
  status: number
  body: Record<string, unknown>
}

/** 抓取所有启用的 RSS 源，按源模式拆解为独立事件条目并完成严格三级分级入库。 */
export async function runRssCheck(): Promise<RssCheckRunResult> {
  if (!(await acquireJobLock(LOCK_KEY, LOCK_STALE_MS))) {
    return {
      status: 409,
      body: { success: false, skipped: true, message: 'Another rss-check run is in progress' },
    }
  }

  const startedAt = Date.now()
  const deadlineAt = startedAt + TOTAL_JOB_BUDGET_MS

  try {
    await ensureDefaultRssSources()
    const sources = await prisma.rssSource.findMany({
      where: { enabled: true },
      orderBy: { createdAt: 'asc' },
    })

    if (sources.length === 0) {
      await recordJobHealth('rss-check', true)
      await prisma.taskLog.create({
        data: {
          taskType: 'rss-check',
          status: 'success',
          message: '无启用的 RSS 源',
        },
      })
      return {
        status: 200,
        body: { success: true, message: 'No enabled RSS sources', entriesCreated: 0, eventsCreated: 0 },
      }
    }

    const gradingCtx = await loadRssGradingContext()
    const results: SourceRunResult[] = []
    let failedSources = 0
    let totalEntries = 0
    let totalEvents = 0
    let totalMajor = 0
    let totalNotable = 0

    for (const source of sources) {
      if (Date.now() >= deadlineAt - 8000) {
        failedSources++
        results.push({
          sourceId: source.id,
          sourceName: source.name,
          status: 'failure',
          entriesCreated: 0,
          eventsCreated: 0,
          major: 0,
          notable: 0,
          truncatedEntries: 0,
          error: '单次任务时间预算耗尽',
        })
        continue
      }

      try {
        const feed = await fetchRssFeed(source.url)
        const candidates = filterRecentRssItems(
          feed.items,
          source.maxItems,
          source.filterRecentOnly,
          startedAt
        )

        if (candidates.length === 0) {
          results.push({
            sourceId: source.id,
            sourceName: source.name,
            status: 'success',
            entriesCreated: 0,
            eventsCreated: 0,
            major: 0,
            notable: 0,
            truncatedEntries: 0,
          })
          continue
        }

        const existing = await prisma.rssEntry.findMany({
          where: {
            sourceId: source.id,
            guidOrLink: { in: candidates.map((c) => c.guidOrLink) },
          },
          select: { guidOrLink: true },
        })
        const existingKeys = new Set(existing.map((e) => e.guidOrLink))
        const freshItems = candidates.filter((c) => !existingKeys.has(c.guidOrLink))

        let entriesCreated = 0
        let eventsCreated = 0
        let major = 0
        let notable = 0
        let truncatedEntries = 0

        for (const item of freshItems) {
          const extracted = await extractAndGradeRssEntry(item, source, gradingCtx, deadlineAt)
          const publishedAt = item.pubDate ?? new Date(startedAt)

          await prisma.$transaction(async (tx) => {
            const entry = await tx.rssEntry.create({
              data: {
                sourceId: source.id,
                guidOrLink: item.guidOrLink,
                title: item.title,
                link: item.link,
                publishedAt,
                rawContent: item.content.slice(0, MAX_STORED_RAW_CHARS),
                truncated: extracted.truncated,
                modelUsed: extracted.modelUsed,
              },
            })

            if (extracted.events.length > 0) {
              await tx.newsItem.createMany({
                data: extracted.events.map((ev) => ({
                  entryId: entry.id,
                  sourceId: source.id,
                  title: ev.title,
                  category: ev.category,
                  summary: ev.summary,
                  url: ev.url || item.link,
                  publishedAt,
                  eventFingerprint: ev.eventFingerprint || null,
                  aiImportance: ev.importance,
                  importanceRule: ev.rule,
                  importanceReason: ev.reason,
                })),
              })
            }
          })

          entriesCreated++
          if (extracted.truncated) truncatedEntries++
          eventsCreated += extracted.events.length
          for (const ev of extracted.events) {
            if (ev.importance === 'major') major++
            else if (ev.importance === 'notable') notable++
          }
        }

        totalEntries += entriesCreated
        totalEvents += eventsCreated
        totalMajor += major
        totalNotable += notable

        results.push({
          sourceId: source.id,
          sourceName: source.name,
          status: 'success',
          entriesCreated,
          eventsCreated,
          major,
          notable,
          truncatedEntries,
        })
      } catch (caught: unknown) {
        const message = caught instanceof Error ? caught.message : String(caught)
        console.error(`[RSS] Failed processing source ${source.name}:`, message)
        failedSources++
        results.push({
          sourceId: source.id,
          sourceName: source.name,
          status: 'failure',
          entriesCreated: 0,
          eventsCreated: 0,
          major: 0,
          notable: 0,
          truncatedEntries: 0,
          error: message,
        })
      }
    }

    const allFailed = failedSources === sources.length
    const firstError = results.find((r) => r.error)?.error
    const message = allFailed
      ? `全部 ${sources.length} 个 RSS 源失败：${firstError || 'unknown'}`
      : `RSS 源 ${sources.length} 个（失败 ${failedSources}），新增期号 ${totalEntries} 篇，拆解事件 ${totalEvents} 条（重大 ${totalMajor} / 关注 ${totalNotable}）`

    await prisma.taskLog.create({
      data: {
        taskType: 'rss-check',
        status: allFailed ? 'failure' : 'success',
        message,
        meta: toJsonValue({
          sourcesRun: sources.length,
          failedSources,
          entriesCreated: totalEntries,
          eventsCreated: totalEvents,
          major: totalMajor,
          notable: totalNotable,
          results,
        }),
      },
    })

    await recordJobHealth('rss-check', !allFailed, allFailed ? message : undefined)

    return {
      status: allFailed ? 500 : 200,
      body: {
        success: !allFailed,
        message,
        sourcesRun: sources.length,
        failedSources,
        entriesCreated: totalEntries,
        eventsCreated: totalEvents,
        major: totalMajor,
        notable: totalNotable,
        results,
      },
    }
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught)
    await prisma.taskLog.create({
      data: {
        taskType: 'rss-check',
        status: 'failure',
        message,
      },
    })
    await recordJobHealth('rss-check', false, message)
    return {
      status: 500,
      body: { success: false, error: message },
    }
  } finally {
    await releaseJobLock(LOCK_KEY)
  }
}
