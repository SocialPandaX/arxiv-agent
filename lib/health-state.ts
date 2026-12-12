export type TrackedJobName = 'arxiv-check' | 'rss-check' | 'digest-and-notify'

export interface JobHealthState {
  job: TrackedJobName
  consecutiveFailures: number
  lastStatus: 'success' | 'failure' | 'idle'
  lastSuccessAt?: string
  lastFailureAt?: string
  lastError?: string
  alertedForCurrentStreak: boolean
}

export const FAILURE_ALERT_THRESHOLD = 2

export function defaultHealthState(job: TrackedJobName): JobHealthState {
  return {
    job,
    consecutiveFailures: 0,
    lastStatus: 'idle',
    alertedForCurrentStreak: false,
  }
}

export function parseHealthState(job: TrackedJobName, raw: string | undefined): JobHealthState {
  if (!raw) return defaultHealthState(job)
  try {
    const parsed = JSON.parse(raw) as Partial<JobHealthState>
    return {
      job,
      consecutiveFailures:
        typeof parsed.consecutiveFailures === 'number' && parsed.consecutiveFailures >= 0
          ? parsed.consecutiveFailures
          : 0,
      lastStatus:
        parsed.lastStatus === 'success' || parsed.lastStatus === 'failure'
          ? parsed.lastStatus
          : 'idle',
      lastSuccessAt: typeof parsed.lastSuccessAt === 'string' ? parsed.lastSuccessAt : undefined,
      lastFailureAt: typeof parsed.lastFailureAt === 'string' ? parsed.lastFailureAt : undefined,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : undefined,
      alertedForCurrentStreak: Boolean(parsed.alertedForCurrentStreak),
    }
  } catch {
    return defaultHealthState(job)
  }
}

/**
 * 纯状态转移：连续失败达到阈值（默认 2 次）且当前失败段未发过告警时触发通知；
 * 成功一次即归零计数并解除抑制。
 */
export function transitionJobHealth(
  prev: JobHealthState,
  outcome: { success: boolean; errorMessage?: string; nowIso: string },
  threshold = FAILURE_ALERT_THRESHOLD
): { next: JobHealthState; shouldAlert: boolean } {
  if (outcome.success) {
    return {
      next: {
        ...prev,
        consecutiveFailures: 0,
        lastStatus: 'success',
        lastSuccessAt: outcome.nowIso,
        lastError: undefined,
        alertedForCurrentStreak: false,
      },
      shouldAlert: false,
    }
  }

  const consecutiveFailures = prev.consecutiveFailures + 1
  const shouldAlert = consecutiveFailures >= threshold && !prev.alertedForCurrentStreak
  return {
    next: {
      ...prev,
      consecutiveFailures,
      lastStatus: 'failure',
      lastFailureAt: outcome.nowIso,
      lastError: (outcome.errorMessage || 'Unknown error').slice(0, 500),
      alertedForCurrentStreak: prev.alertedForCurrentStreak,
    },
    shouldAlert,
  }
}
