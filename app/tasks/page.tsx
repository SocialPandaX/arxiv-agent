import { requireAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import { getAllJobHealth, TRACKED_JOBS } from '@/lib/ops'
import TasksClient from './TasksClient'

export const dynamic = 'force-dynamic'

export default async function TasksPage() {
  await requireAuth()

  const [tasks, health] = await Promise.all([
    prisma.taskLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    getAllJobHealth(),
  ])

  const serializedLogs = tasks.map((t) => ({
    id: t.id,
    taskType: t.taskType,
    status: t.status,
    message: t.message,
    createdAt: t.createdAt.toISOString(),
  }))

  const healthCards = TRACKED_JOBS.map((meta) => ({
    ...meta,
    state: health.find((h) => h.job === meta.key) || {
      job: meta.key,
      consecutiveFailures: 0,
      lastStatus: 'idle' as const,
      alertedForCurrentStreak: false,
    },
  }))

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">任务与运行状态</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          监控错峰 Cron 健康状态（单环节连续失败 2 次自动发异常提醒邮件），并支持按步骤手动触发
        </p>
      </div>

      <TasksClient tasks={serializedLogs} healthCards={healthCards} />
    </div>
  )
}
