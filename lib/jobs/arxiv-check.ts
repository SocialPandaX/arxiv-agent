import type { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import {
  fetchArxivPapers,
  fetchArxivFeed,
  type ArxivFetchOptions,
  type ArxivFeedSnapshot,
  type ArxivPaper,
} from '@/lib/arxiv'
import {
  buildArxivFetchPlan,
  canUseRssWithoutReconciliation,
  arxivCheckpointKey,
  parseArxivCheckpoint,
  serializeArxivCheckpoint,
  isFeedFresh,
  selectPapers,
  type ArxivTaskPlan,
} from '@/lib/arxiv-plan'
import { loadPaperGradingContext, summarizeAndGradePaper } from '@/lib/llm'
import { acquireJobLock, recordJobHealth, releaseJobLock } from '@/lib/ops'
import { sleep, type RetryError, type RetryEvent } from '@/lib/rate-limit'

const LOCK_KEY = 'daily_check_lock'
const LOCK_STALE_MS = 10 * 60 * 1000
const ARXIV_ACQUISITION_MS = 160 * 1000
const TOTAL_JOB_BUDGET_MS = 280 * 1000
const ARXIV_MIN_INTERVAL_MS = 3000
const RSS_GRACE_AGE_MS = 60 * 60 * 60 * 1000

interface TaskResult {
  taskId: string
  taskName: string
  created: number
  major: number
  notable: number
  fetchStatus: 'success' | 'failure'
  fetchSource?: 'rss' | 'search' | 'rss+search'
  fetchCompletedAt?: string
  error?: string
}

interface RequestDiagnostic {
  key: string
  kind: 'feed' | 'search'
  attempts: number
  retries: number
  retryWaitMs: number
  firstStatus?: number
  finalStatus?: number
  retryAfter?: string
  retryAfterMs?: number
  retrySkippedReason?: string
  error?: string
}

interface AppError extends RetryError {
  code?: string
  retryAfter?: string
}

type FetchOutcome<T> =
  | { ok: true; value: T; diagnostic: RequestDiagnostic }
  | { ok: false; error: AppError; diagnostic: RequestDiagnostic }

type TaskFetchOutcome =
  | { ok: true; papers: ArxivPaper[]; source: 'rss' | 'search' | 'rss+search' }
  | { ok: false; error: AppError }

function asAppError(error: unknown): AppError {
  return error instanceof Error ? (error as AppError) : (new Error(String(error)) as AppError)
}

function errorStatus(error: unknown): number | undefined {
  const value = asAppError(error)
  return value.status || value.statusCode || value.response?.status
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
}

export interface ArxivCheckRunResult {
  status: number
  body: Record<string, unknown>
}

/** 抓取启用的 arXiv 任务，生成中文摘要与严格三级分级并静默入库（邮件交由 digest-and-notify 统一合并发送）。 */
export async function runArxivCheck(): Promise<ArxivCheckRunResult> {
  if (!(await acquireJobLock(LOCK_KEY, LOCK_STALE_MS))) {
    return {
      status: 409,
      body: { success: false, skipped: true, message: 'Another arxiv-check run is in progress' },
    }
  }

  const startedAt = Date.now()
  const arxivDeadlineAt = startedAt + ARXIV_ACQUISITION_MS
  const jobDeadlineAt = startedAt + TOTAL_JOB_BUDGET_MS
  const runNow = new Date(startedAt)
  const windowFrom = new Date(startedAt - 48 * 60 * 60 * 1000)

  try {
    const tasks = await prisma.task.findMany({ where: { enabled: true } })
    if (tasks.length === 0) {
      await recordJobHealth('arxiv-check', true)
      await prisma.taskLog.create({
        data: {
          taskType: 'arxiv-check',
          status: 'success',
          message: '无启用的 arXiv 追踪任务',
        },
      })
      return {
        status: 200,
        body: { success: true, message: 'No enabled tasks', fetched: 0, created: 0 },
      }
    }

    const gradingCtx = await loadPaperGradingContext()
    const plan = buildArxivFetchPlan(tasks)
    const planByTaskId = new Map(plan.tasks.map((taskPlan) => [taskPlan.taskId, taskPlan]))

    const checkpointConfigs = await prisma.config.findMany({
      where: { key: { in: tasks.map((task) => arxivCheckpointKey(task.id)) } },
    })
    const checkpoints = new Map(
      checkpointConfigs.flatMap((config) => {
        const checkpoint = parseArxivCheckpoint(config.value)
        if (!checkpoint) return []
        const taskId = config.key.slice(config.key.indexOf(':') + 1)
        return [[taskId, checkpoint] as const]
      })
    )

    let totalFetched = 0
    let totalCreated = 0
    let totalMajor = 0
    let totalNotable = 0
    let failedTasks = 0
    let failedSummaries = 0
    let actualArxivAttempts = 0
    let cacheHits = 0
    let totalRetryWaitMs = 0
    let logicalFeedRequests = 0
    let logicalSearchRequests = 0
    let lastAttemptStartedAt = 0
    let circuitError: AppError | null = null
    const taskResults: TaskResult[] = []
    const requestDiagnostics: RequestDiagnostic[] = []
    const requestCache = new Map<string, Promise<FetchOutcome<unknown>>>()

    const beforeArxivAttempt = async () => {
      if (circuitError) throw circuitError
      const waitMs = Math.max(0, ARXIV_MIN_INTERVAL_MS - (Date.now() - lastAttemptStartedAt))
      if (Date.now() + waitMs >= arxivDeadlineAt) {
        const error = new Error('arXiv acquisition budget exhausted') as AppError
        error.code = 'ARXIV_BUDGET_EXHAUSTED'
        throw error
      }
      if (waitMs > 0) await sleep(waitMs)
      if (Date.now() >= arxivDeadlineAt) {
        const error = new Error('arXiv acquisition budget exhausted') as AppError
        error.code = 'ARXIV_BUDGET_EXHAUSTED'
        throw error
      }
      lastAttemptStartedAt = Date.now()
      actualArxivAttempts++
    }

    const runArxivRequest = async <T,>(
      key: string,
      kind: 'feed' | 'search',
      fetcher: (options: ArxivFetchOptions) => Promise<T>
    ): Promise<FetchOutcome<T>> => {
      const cached = requestCache.get(key)
      if (cached) {
        cacheHits++
        return cached as Promise<FetchOutcome<T>>
      }
      if (kind === 'feed') logicalFeedRequests++
      else logicalSearchRequests++

      const diagnostic: RequestDiagnostic = {
        key,
        kind,
        attempts: 0,
        retries: 0,
        retryWaitMs: 0,
      }
      requestDiagnostics.push(diagnostic)

      const promise = (async (): Promise<FetchOutcome<T>> => {
        if (circuitError) {
          diagnostic.error = circuitError.message
          diagnostic.finalStatus = errorStatus(circuitError)
          return { ok: false, error: circuitError, diagnostic }
        }
        const attemptsBefore = actualArxivAttempts
        const onRetry = (event: RetryEvent) => {
          diagnostic.retries++
          diagnostic.retryWaitMs += event.delayMs
          totalRetryWaitMs += event.delayMs
          diagnostic.firstStatus ??= event.status
          diagnostic.retryAfterMs ??= event.retryAfterMs
        }
        try {
          const value = await fetcher({
            deadlineAt: arxivDeadlineAt,
            beforeAttempt: beforeArxivAttempt,
            onRetry,
          })
          diagnostic.attempts = actualArxivAttempts - attemptsBefore
          diagnostic.finalStatus = 200
          return { ok: true, value, diagnostic }
        } catch (caught: unknown) {
          const error = asAppError(caught)
          diagnostic.attempts = actualArxivAttempts - attemptsBefore
          const attempts = Array.isArray(error.retryAttempts) ? error.retryAttempts : []
          diagnostic.firstStatus ??= attempts[0]?.status || errorStatus(error)
          diagnostic.finalStatus = attempts[attempts.length - 1]?.status || errorStatus(error)
          diagnostic.retryAfter = error?.retryAfter
          diagnostic.retryAfterMs ??= error?.retryAfterMs
          diagnostic.retrySkippedReason = error?.retrySkippedReason
          diagnostic.error = error?.message || String(error)
          if (diagnostic.finalStatus === 429) circuitError = error
          return { ok: false, error, diagnostic }
        }
      })()

      requestCache.set(key, promise as Promise<FetchOutcome<unknown>>)
      return promise
    }

    const feedOutcomes = new Map<string, FetchOutcome<ArxivFeedSnapshot>>()
    for (const category of plan.categories) {
      const outcome = await runArxivRequest(`feed:${category.toLowerCase()}`, 'feed', (options) =>
        fetchArxivFeed(category, options)
      )
      feedOutcomes.set(category.toLowerCase(), outcome)
    }

    const searchOutcomes = new Map<string, FetchOutcome<ArxivPaper[]>>()
    for (const group of plan.searchGroups) {
      const outcome = await runArxivRequest(group.key, 'search', (options) =>
        fetchArxivPapers(group.query, group.maxResults, windowFrom, runNow, options)
      )
      searchOutcomes.set(group.key, outcome)
    }

    const categoryMaxResults = new Map<string, number>()
    for (const taskPlan of plan.tasks) {
      if (taskPlan.kind !== 'category') continue
      categoryMaxResults.set(
        taskPlan.key,
        Math.max(categoryMaxResults.get(taskPlan.key) || 0, taskPlan.maxResults)
      )
    }

    const taskFetchOutcomes = new Map<string, TaskFetchOutcome>()
    for (const taskPlan of plan.tasks) {
      if (taskPlan.kind === 'search') {
        const outcome = searchOutcomes.get(taskPlan.key)
        if (!outcome || !outcome.ok) {
          taskFetchOutcomes.set(taskPlan.taskId, {
            ok: false,
            error: outcome && !outcome.ok ? outcome.error : new Error('Missing arXiv search result'),
          })
          continue
        }
        taskFetchOutcomes.set(taskPlan.taskId, {
          ok: true,
          papers: selectPapers([outcome.value], taskPlan.maxResults, windowFrom, runNow),
          source: 'search',
        })
        continue
      }

      const feedSources: ArxivPaper[][] = []
      let feedsComplete = true
      let feedsCurrent = true
      let feedsWithinGrace = true
      for (const category of taskPlan.categories) {
        const outcome = feedOutcomes.get(category.toLowerCase())
        if (!outcome || !outcome.ok) {
          feedsComplete = false
          feedsCurrent = false
          feedsWithinGrace = false
          continue
        }
        feedSources.push(outcome.value.papers)
        if (!isFeedFresh(outcome.value, runNow)) feedsCurrent = false
        if (!isFeedFresh(outcome.value, runNow, RSS_GRACE_AGE_MS)) feedsWithinGrace = false
      }

      const checkpoint = checkpoints.get(taskPlan.taskId)
      const matchingCheckpoint =
        checkpoint?.queryKey === taskPlan.key ? checkpoint.completedAt : undefined
      const useRssOnly = canUseRssWithoutReconciliation(
        feedsComplete,
        feedsCurrent,
        feedsWithinGrace,
        matchingCheckpoint,
        runNow
      )

      if (useRssOnly) {
        taskFetchOutcomes.set(taskPlan.taskId, {
          ok: true,
          papers: selectPapers(feedSources, taskPlan.maxResults, windowFrom, runNow),
          source: 'rss',
        })
        continue
      }

      const reconciliation = await runArxivRequest(`search:${taskPlan.query}`, 'search', (options) =>
        fetchArxivPapers(
          taskPlan.query,
          categoryMaxResults.get(taskPlan.key) || taskPlan.maxResults,
          windowFrom,
          runNow,
          options
        )
      )
      if (!reconciliation.ok) {
        taskFetchOutcomes.set(taskPlan.taskId, { ok: false, error: reconciliation.error })
        continue
      }

      taskFetchOutcomes.set(taskPlan.taskId, {
        ok: true,
        papers: selectPapers([...feedSources, reconciliation.value], taskPlan.maxResults, windowFrom, runNow),
        source: feedSources.length > 0 ? 'rss+search' : 'search',
      })
    }

    for (const task of tasks) {
      const taskPlan: ArxivTaskPlan | undefined = planByTaskId.get(task.id)
      const fetchOutcome = taskFetchOutcomes.get(task.id)
      if (!taskPlan || !fetchOutcome || !fetchOutcome.ok) {
        const error =
          fetchOutcome && !fetchOutcome.ok ? fetchOutcome.error : new Error('Missing task fetch plan')
        failedTasks++
        taskResults.push({
          taskId: task.id,
          taskName: task.name,
          created: 0,
          major: 0,
          notable: 0,
          fetchStatus: 'failure',
          error: error.message || String(error),
        })
        continue
      }

      const papers = fetchOutcome.papers
      const existingPapers =
        papers.length > 0
          ? await prisma.paper.findMany({
              where: { arxivId: { in: papers.map((p) => p.arxivId) } },
              select: { arxivId: true },
            })
          : []
      const existingIds = new Set(existingPapers.map((p) => p.arxivId))
      const newPapers = papers.filter((p) => !existingIds.has(p.arxivId))

      let taskCreated = 0
      let taskMajor = 0
      let taskNotable = 0

      for (let i = 0; i < newPapers.length; i++) {
        const paper = newPapers[i]
        if (i > 0 && Date.now() + 1000 < jobDeadlineAt) await sleep(600)

        let summaryZh: string | null = null
        let status = 'summarized'
        let aiImportance: 'major' | 'notable' | 'normal' = 'normal'
        let importanceRule: string | null = null
        let importanceReason: string | null = null

        if (Date.now() >= jobDeadlineAt - 4000) {
          status = 'pending'
          importanceReason = '单次任务时间预算耗尽，待后续补总结'
          failedSummaries++
        } else {
          try {
            const graded = await summarizeAndGradePaper(
              {
                title: paper.title,
                authors: paper.authors,
                abstract: paper.summary,
                categories: paper.categories,
              },
              gradingCtx,
              jobDeadlineAt
            )
            summaryZh = graded.summaryZh
            aiImportance = graded.importance
            importanceRule = graded.rule
            importanceReason = graded.reason
          } catch (caught: unknown) {
            const error = asAppError(caught)
            console.error(`summarize/grade failed for ${paper.arxivId}:`, error.message)
            status = 'pending'
            failedSummaries++
          }
        }

        try {
          await prisma.paper.create({
            data: {
              arxivId: paper.arxivId,
              title: paper.title,
              authors: paper.authors,
              summary: paper.summary,
              pdfUrl: paper.pdfUrl,
              publishedAt: paper.publishedAt,
              categories: paper.categories,
              status,
              summaryZh,
              taskId: task.id,
              aiImportance,
              importanceRule,
              importanceReason,
            },
          })
          taskCreated++
          if (aiImportance === 'major') taskMajor++
          else if (aiImportance === 'notable') taskNotable++
        } catch (caught: unknown) {
          const error = asAppError(caught)
          if (error.code === 'P2002') {
            console.warn(`Paper ${paper.arxivId} already exists, skipping`)
            continue
          }
          throw error
        }
      }

      totalFetched += papers.length
      totalCreated += taskCreated
      totalMajor += taskMajor
      totalNotable += taskNotable

      const fetchCompletedAt = new Date().toISOString()
      const checkpointValue = serializeArxivCheckpoint(taskPlan.key, new Date(fetchCompletedAt))
      await prisma.config
        .upsert({
          where: { key: arxivCheckpointKey(task.id) },
          update: { value: checkpointValue },
          create: { key: arxivCheckpointKey(task.id), value: checkpointValue },
        })
        .catch((error) => {
          console.error(`Failed to save checkpoint for task ${task.id}:`, error.message)
        })

      taskResults.push({
        taskId: task.id,
        taskName: task.name,
        created: taskCreated,
        major: taskMajor,
        notable: taskNotable,
        fetchStatus: 'success',
        fetchSource: fetchOutcome.source,
        fetchCompletedAt,
      })
    }

    const allFailed = failedTasks === tasks.length
    const firstError = taskResults.find((r) => r.error)?.error
    const message = allFailed
      ? `全部 ${tasks.length} 个任务失败：${firstError || 'unknown'}`
      : `任务 ${tasks.length} 个（失败 ${failedTasks}），抓取 ${totalFetched} 篇，新增 ${totalCreated} 篇（重大 ${totalMajor} / 关注 ${totalNotable}），总结失败 ${failedSummaries}`

    await prisma.taskLog.create({
      data: {
        taskType: 'arxiv-check',
        status: allFailed ? 'failure' : 'success',
        message,
        meta: toJsonValue({
          runNow: runNow.toISOString(),
          windowFrom: windowFrom.toISOString(),
          tasksRun: tasks.length,
          failedTasks,
          failedSummaries,
          logicalFeedRequests,
          logicalSearchRequests,
          actualArxivAttempts,
          cacheHits,
          totalRetryWaitMs,
          circuitOpened: Boolean(circuitError),
          requestDiagnostics,
          fetched: totalFetched,
          created: totalCreated,
          major: totalMajor,
          notable: totalNotable,
          taskResults,
        }),
      },
    })

    await recordJobHealth('arxiv-check', !allFailed, allFailed ? message : undefined)

    return {
      status: allFailed ? 500 : 200,
      body: {
        success: !allFailed,
        message,
        tasksRun: tasks.length,
        failedTasks,
        failedSummaries,
        fetched: totalFetched,
        created: totalCreated,
        major: totalMajor,
        notable: totalNotable,
        taskResults,
      },
    }
  } catch (caught: unknown) {
    const error = asAppError(caught)
    await prisma.taskLog.create({
      data: {
        taskType: 'arxiv-check',
        status: 'failure',
        message: error.message,
      },
    })
    await recordJobHealth('arxiv-check', false, error.message)
    return {
      status: 500,
      body: { success: false, error: error.message || 'Unknown error' },
    }
  } finally {
    await releaseJobLock(LOCK_KEY)
  }
}
