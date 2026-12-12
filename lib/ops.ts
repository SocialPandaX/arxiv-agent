import prisma from './db'
import { sendFailureAlertEmail } from './email'
import {
  parseHealthState,
  transitionJobHealth,
  type JobHealthState,
  type TrackedJobName,
} from './health-state'

export { transitionJobHealth }

const HEALTH_KEY_PREFIX = 'job_health:'

export const TRACKED_JOBS: Array<{ key: TrackedJobName; label: string; scheduleLabel: string }> = [
  { key: 'arxiv-check', label: 'arXiv 论文抓取', scheduleLabel: '每日 14:00 (UTC 06:00)' },
  { key: 'rss-check', label: 'RSS 资讯抓取', scheduleLabel: '每日 20:15 (UTC 12:15)' },
  { key: 'digest-and-notify', label: '综合简报与发信', scheduleLabel: '每日 20:30 (UTC 12:30)' },
]

function jobLabelOf(job: TrackedJobName): string {
  return TRACKED_JOBS.find((item) => item.key === job)?.label || job
}

export async function acquireJobLock(lockKey: string, staleMs = 10 * 60 * 1000): Promise<boolean> {
  const existing = await prisma.config.findUnique({ where: { key: lockKey } })
  if (existing && Date.now() - existing.updatedAt.getTime() < staleMs) {
    return false
  }
  try {
    if (existing) {
      await prisma.config.update({
        where: { key: lockKey },
        data: { value: new Date().toISOString() },
      })
    } else {
      await prisma.config.create({
        data: { key: lockKey, value: new Date().toISOString() },
      })
    }
    return true
  } catch {
    return false
  }
}

export async function releaseJobLock(lockKey: string): Promise<void> {
  await prisma.config.deleteMany({ where: { key: lockKey } }).catch(() => {})
}

export async function recordJobHealth(
  job: TrackedJobName,
  success: boolean,
  errorMessage?: string
): Promise<JobHealthState> {
  const key = `${HEALTH_KEY_PREFIX}${job}`
  const existing = await prisma.config.findUnique({ where: { key } })
  const prev = parseHealthState(job, existing?.value)
  const { next, shouldAlert } = transitionJobHealth(prev, {
    success,
    errorMessage,
    nowIso: new Date().toISOString(),
  })

  if (shouldAlert) {
    try {
      const sent = await sendFailureAlertEmail({
        jobKey: job,
        jobLabel: jobLabelOf(job),
        consecutiveFailures: next.consecutiveFailures,
        errorMessage: next.lastError || 'Unknown error',
      })
      if (sent) {
        next.alertedForCurrentStreak = true
        await prisma.taskLog.create({
          data: {
            taskType: 'failure-alert',
            status: 'success',
            message: `已发送 ${jobLabelOf(job)} 连续失败 ${next.consecutiveFailures} 次异常提醒`,
            meta: { job, consecutiveFailures: next.consecutiveFailures },
          },
        })
      }
    } catch (err) {
      console.error(`[Ops] Failed to send failure alert email for ${job}:`, err)
    }
  }

  const serialized = JSON.stringify(next)
  await prisma.config.upsert({
    where: { key },
    update: { value: serialized },
    create: { key, value: serialized },
  })
  return next
}

export async function getAllJobHealth(): Promise<JobHealthState[]> {
  const keys = TRACKED_JOBS.map((item) => `${HEALTH_KEY_PREFIX}${item.key}`)
  const rows = await prisma.config.findMany({ where: { key: { in: keys } } })
  const map = new Map(rows.map((r) => [r.key, r.value]))
  return TRACKED_JOBS.map((item) => parseHealthState(item.key, map.get(`${HEALTH_KEY_PREFIX}${item.key}`)))
}

export async function buildWeeklyHealthSummary(since: Date, until: Date): Promise<string> {
  const logs = await prisma.taskLog.findMany({
    where: {
      createdAt: { gte: since, lte: until },
      taskType: { in: ['arxiv-check', 'daily-check', 'rss-check', 'digest-and-notify'] },
    },
    select: { taskType: true, status: true },
  })

  const tally = (types: string[]) => {
    const matched = logs.filter((l) => types.includes(l.taskType))
    const ok = matched.filter((l) => l.status === 'success').length
    const fail = matched.length - ok
    return { ok, fail }
  }

  const arxiv = tally(['arxiv-check', 'daily-check'])
  const rss = tally(['rss-check'])
  const digest = tally(['digest-and-notify'])

  return `运行健康摘要：论文抓取 成功 ${arxiv.ok} / 失败 ${arxiv.fail} · RSS 抓取 成功 ${rss.ok} / 失败 ${rss.fail} · 简报汇总 成功 ${digest.ok} / 失败 ${digest.fail}`
}
