import { safeHttpUrl } from './grading'
import type { DigestImage, DigestModelInfo } from './providers/types'
import { getAppSettings, getRecipientList } from './settings'
import type { DigestHighlightItem } from '@/types'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

function getAppBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_URL || '').trim().replace(/\/+$/, '')
}

async function sendViaResendApi(payload: {
  to: string[]
  from: string
  subject: string
  html: string
  text: string
  image?: DigestImage
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not set')
  }
  if (payload.to.length === 0) {
    throw new Error('全局收件邮箱 email_to 未配置')
  }

  const body: Record<string, unknown> = {
    from: payload.from,
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  }

  if (payload.image) {
    body.attachments = [
      {
        filename: `paperboy-digest.${payload.image.format}`,
        content: payload.image.base64,
        content_id: 'paperboy-digest-image',
        content_type: `image/${payload.image.format}`,
      },
    ]
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`Resend API error ${response.status}: ${errText.slice(0, 300)}`)
  }
}

async function resolveMailAddresses(): Promise<{ to: string[]; from: string } | null> {
  const settings = await getAppSettings()
  const to = getRecipientList(settings.emailTo)
  if (to.length === 0) return null
  const rawFrom =
    settings.emailFrom ||
    process.env.RESEND_FROM_EMAIL ||
    process.env.EMAIL_FROM ||
    'onboarding@resend.dev'
  const from = isValidEmail(rawFrom) ? rawFrom.trim() : 'onboarding@resend.dev'
  return { to, from }
}

function renderHighlightCardHtml(item: DigestHighlightItem, appUrl: string): string {
  const badgeColor =
    item.kind === 'paper'
      ? 'background:#eef2ff;color:#3730a3;'
      : 'background:#fef2f2;color:#b91c1c;'
  const badgeLabel = item.kind === 'paper' ? '论文' : item.category || '资讯'
  const externalUrl = safeHttpUrl(item.url)
  const internalUrl = item.kind === 'paper' && item.arxivId && appUrl ? `${appUrl}/paper/${encodeURIComponent(item.arxivId)}` : ''

  return `
    <div style="margin-bottom:20px;padding:16px 18px;border:1px solid #e2e8f0;border-radius:10px;background:#ffffff;">
      <div style="margin-bottom:8px;">
        <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;${badgeColor}">${escapeHtml(badgeLabel)}</span>
        ${item.rule ? `<span style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;font-size:12px;background:#fef3c7;color:#92400e;">命中 ${escapeHtml(item.rule)}</span>` : ''}
        <span style="margin-left:8px;font-size:12px;color:#64748b;">${escapeHtml(item.sourceLabel)}</span>
      </div>
      <h3 style="margin:0 0 8px;font-size:17px;line-height:1.4;color:#0f172a;">
        ${externalUrl ? `<a href="${escapeHtml(externalUrl)}" style="color:#0f172a;text-decoration:none;" target="_blank">${escapeHtml(item.title)}</a>` : escapeHtml(item.title)}
      </h3>
      <p style="margin:0 0 10px;font-size:14px;line-height:1.65;color:#334155;">${escapeHtml(item.summary)}</p>
      ${item.reason ? `<p style="margin:0 0 10px;padding:8px 10px;border-radius:6px;background:#fffbeb;font-size:13px;color:#78350f;"><strong>判定理由：</strong>${escapeHtml(item.reason)}</p>` : ''}
      <div style="font-size:13px;">
        ${externalUrl ? `<a href="${escapeHtml(externalUrl)}" style="color:#2563eb;text-decoration:none;margin-right:14px;" target="_blank">查看原文 →</a>` : ''}
        ${internalUrl ? `<a href="${escapeHtml(internalUrl)}" style="color:#2563eb;text-decoration:none;" target="_blank">深入分析 →</a>` : ''}
      </div>
    </div>
  `
}

function renderFooterHtml(modelInfo?: DigestModelInfo, healthSummary?: string): string {
  return `
    <footer style="margin-top:28px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;line-height:1.7;">
      ${healthSummary ? `<p style="margin:0 0 8px;color:#64748b;">${escapeHtml(healthSummary)}</p>` : ''}
      <p style="margin:0;">由 Paperboy 自动生成，仅在重大动态或周报时推送</p>
      ${modelInfo ? `<p style="margin:6px 0 0;">文本模型：${escapeHtml(modelInfo.summaryModel)}</p><p style="margin:2px 0 0;">生图模型：${escapeHtml(modelInfo.imageModel)}</p>` : ''}
    </footer>
  `
}

export async function sendMajorAlertEmail(input: {
  dateLabel: string
  digestId: string
  overview: string
  featuredMajor: DigestHighlightItem[]
  overflowCount: number
  otherNewsCount: number
  otherPapersCount: number
  notableCount: number
  image?: DigestImage
  modelInfo?: DigestModelInfo
}): Promise<boolean> {
  if (input.featuredMajor.length === 0) return false
  const addresses = await resolveMailAddresses()
  if (!addresses) {
    console.warn('[Email] Skipping major alert: email_to is not configured.')
    return false
  }

  const totalMajor = input.featuredMajor.length + input.overflowCount
  const appUrl = getAppBaseUrl()
  const digestUrl = appUrl ? `${appUrl}/?digest=${encodeURIComponent(input.digestId)}` : ''
  const subject = `[Paperboy 重大] ${input.dateLabel}（${totalMajor} 条重要动态）`

  const archiveLine = `今日另归档 ${input.otherNewsCount} 条资讯、${input.otherPapersCount} 篇论文（含 ${input.notableCount} 条值得关注）`
  const html = `
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head><meta charset="UTF-8"><title>${escapeHtml(subject)}</title></head>
    <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
      <div style="max-width:680px;margin:0 auto;">
        <div style="margin-bottom:20px;">
          <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#b91c1c;text-transform:uppercase;">PAPERBOY <span style="margin-left:8px;font-weight:600;letter-spacing:0;">重大提醒</span></p>
          <h1 style="margin:0;font-size:22px;color:#0f172a;">${escapeHtml(input.dateLabel)} 发现 ${totalMajor} 条重大动态</h1>
        </div>
        ${input.overview ? `
        <div style="margin-bottom:20px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;font-size:14px;line-height:1.7;color:#334155;">
          <div style="font-size:11px;font-weight:600;color:#64748b;margin-bottom:6px;letter-spacing:0.04em;">当日总览</div>
          ${escapeHtml(input.overview)}
        </div>` : ''}
        ${input.image ? `<img src="cid:paperboy-digest-image" alt="${escapeHtml(input.image.alt)}" width="632" style="display:block;width:100%;max-width:632px;height:auto;border-radius:10px;margin-bottom:20px;" />` : ''}
        ${input.featuredMajor.map((item) => renderHighlightCardHtml(item, appUrl)).join('')}
        ${input.overflowCount > 0 ? `
        <p style="margin:12px 0;padding:10px 14px;background:#fef2f2;border-radius:8px;font-size:13px;color:#991b1b;">
          其余 <strong>${input.overflowCount}</strong> 条重大动态因单封邮件条数上限未展开${digestUrl ? `，<a href="${escapeHtml(digestUrl)}" style="color:#991b1b;font-weight:600;">前往网页查看全部 →</a>` : '，请前往网页查看全部。'}
        </p>` : ''}
        <p style="margin:18px 0 0;font-size:13px;color:#475569;line-height:1.6;">
          <span>${escapeHtml(archiveLine)}</span>${digestUrl ? `<br /><a href="${escapeHtml(digestUrl)}" style="display:inline-block;margin-top:6px;color:#2563eb;text-decoration:none;font-weight:500;">前往网页查看完整归档 →</a>` : ''}
        </p>
        ${renderFooterHtml(input.modelInfo)}
      </div>
    </body>
    </html>
  `

  const textLines = [
    subject,
    '='.repeat(40),
    input.overview,
    '',
    ...input.featuredMajor.map(
      (item, idx) =>
        `${idx + 1}. [${item.kind === 'paper' ? '论文' : item.category || '资讯'}]${item.rule ? ` [${item.rule}]` : ''} ${item.title}\n` +
        `来源：${item.sourceLabel}\n${item.summary}\n` +
        (item.reason ? `理由：${item.reason}\n` : '') +
        `链接：${item.url}`
    ),
    input.overflowCount > 0 ? `\n其余 ${input.overflowCount} 条重大动态请前往网页查看。` : '',
    `\n${archiveLine}${digestUrl ? `：${digestUrl}` : ''}`,
    input.modelInfo
      ? `\n文本模型：${input.modelInfo.summaryModel}\n生图模型：${input.modelInfo.imageModel}`
      : '',
  ].filter(Boolean)

  await sendViaResendApi({
    ...addresses,
    subject,
    html,
    text: textLines.join('\n'),
    image: input.image,
  })
  return true
}

export async function sendWeeklyDigestEmail(input: {
  rangeLabel: string
  digestId: string
  overview: string
  majorItems: DigestHighlightItem[]
  notableItems: DigestHighlightItem[]
  fallbackNormalUsed?: boolean
  counts: { newsTotal: number; papersTotal: number }
  healthSummary: string
  image?: DigestImage
  modelInfo?: DigestModelInfo
}): Promise<boolean> {
  const addresses = await resolveMailAddresses()
  if (!addresses) {
    console.warn('[Email] Skipping weekly digest: email_to is not configured.')
    return false
  }

  const appUrl = getAppBaseUrl()
  const digestUrl = appUrl ? `${appUrl}/?digest=${encodeURIComponent(input.digestId)}` : ''
  const subject = `[Paperboy 周报] ${input.rangeLabel} 精选汇总`

  const secondaryHeading = input.fallbackNormalUsed ? '本周收录摘选' : '值得关注'
  const secondaryHtml = input.notableItems
    .slice(0, 15)
    .map((item) => {
      const link = safeHttpUrl(item.url)
      const tag = item.kind === 'paper' ? '论文' : item.category || '资讯'
      return `
        <li style="margin-bottom:10px;line-height:1.6;color:#334155;">
          <span style="font-size:12px;color:#64748b;">[${escapeHtml(tag)}]</span>
          <strong>${link ? `<a href="${escapeHtml(link)}" style="color:#0f172a;text-decoration:none;" target="_blank">${escapeHtml(item.title)}</a>` : escapeHtml(item.title)}</strong>：
          ${escapeHtml(item.summary)}
        </li>
      `
    })
    .join('')

  const html = `
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head><meta charset="UTF-8"><title>${escapeHtml(subject)}</title></head>
    <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
      <div style="max-width:680px;margin:0 auto;">
        <div style="margin-bottom:20px;">
          <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#334155;text-transform:uppercase;">PAPERBOY <span style="margin-left:8px;font-weight:600;letter-spacing:0;">每周精选</span></p>
          <h1 style="margin:0;font-size:22px;color:#0f172a;">${escapeHtml(input.rangeLabel)} 周报汇总</h1>
          <p style="margin:6px 0 0;font-size:13px;color:#64748b;">本周共收录 ${input.counts.newsTotal} 条资讯、${input.counts.papersTotal} 篇论文${digestUrl ? `<span style="margin-left:12px;"><a href="${escapeHtml(digestUrl)}" style="color:#2563eb;text-decoration:none;">在网页查看完整归档 →</a></span>` : ''}</p>
        </div>
        <div style="margin-bottom:20px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;font-size:14px;line-height:1.7;color:#334155;white-space:pre-line;">
          <div style="font-size:11px;font-weight:600;color:#64748b;margin-bottom:6px;letter-spacing:0.04em;">本周总览</div>
          ${escapeHtml(input.overview)}
        </div>
        ${input.image ? `<img src="cid:paperboy-digest-image" alt="${escapeHtml(input.image.alt)}" width="632" style="display:block;width:100%;max-width:632px;height:auto;border-radius:10px;margin-bottom:20px;" />` : ''}
        ${input.majorItems.length > 0 ? `
          <h2 style="font-size:16px;color:#991b1b;margin:24px 0 12px;">本周重大（${input.majorItems.length}）</h2>
          ${input.majorItems.map((item) => renderHighlightCardHtml(item, appUrl)).join('')}
        ` : ''}
        ${secondaryHtml ? `
          <h2 style="font-size:16px;color:#0f172a;margin:24px 0 12px;">${secondaryHeading}</h2>
          <ul style="padding-left:18px;margin:0;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding-top:14px;padding-bottom:8px;padding-right:16px;">
            ${secondaryHtml}
          </ul>
        ` : ''}
        ${renderFooterHtml(input.modelInfo, input.healthSummary)}
      </div>
    </body>
    </html>
  `

  const textParts = [
    subject,
    `本周共收录 ${input.counts.newsTotal} 条资讯、${input.counts.papersTotal} 篇论文`,
    '='.repeat(40),
    input.overview,
    '',
    ...(input.majorItems.length > 0
      ? [
          `【本周重大 (${input.majorItems.length})】`,
          ...input.majorItems.map((item, i) => `${i + 1}. ${item.title}\n${item.summary}\n${item.url}`),
          '',
        ]
      : []),
    ...(input.notableItems.length > 0
      ? [
          `【${secondaryHeading}】`,
          ...input.notableItems.slice(0, 15).map((item, i) => `${i + 1}. ${item.title}：${item.summary}`),
          '',
        ]
      : []),
    input.healthSummary,
    digestUrl ? `网页归档：${digestUrl}` : '',
  ].filter(Boolean)

  await sendViaResendApi({
    ...addresses,
    subject,
    html,
    text: textParts.join('\n'),
    image: input.image,
  })
  return true
}

export async function sendFailureAlertEmail(input: {
  jobLabel: string
  jobKey: string
  consecutiveFailures: number
  errorMessage: string
}): Promise<boolean> {
  const addresses = await resolveMailAddresses()
  if (!addresses) return false

  const appUrl = getAppBaseUrl()
  const tasksUrl = appUrl ? `${appUrl}/tasks` : ''
  const subject = `[Paperboy 异常提醒] ${input.jobLabel} 已连续失败 ${input.consecutiveFailures} 次`

  const html = `
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head><meta charset="UTF-8"><title>${escapeHtml(subject)}</title></head>
    <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #fecaca;border-radius:10px;padding:24px;">
        <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#b91c1c;">PAPERBOY <span style="margin-left:8px;letter-spacing:0;">运维异常提醒</span></p>
        <h1 style="margin:0 0 12px;font-size:20px;">${escapeHtml(input.jobLabel)}（${escapeHtml(input.jobKey)}）连续失败 ${input.consecutiveFailures} 次</h1>
        <p style="margin:0 0 12px;font-size:14px;color:#334155;">最近一次错误信息：</p>
        <pre style="margin:0 0 16px;padding:12px;background:#fef2f2;border-radius:6px;font-size:13px;color:#991b1b;white-space:pre-wrap;word-break:break-word;">${escapeHtml(input.errorMessage)}</pre>
        <p style="margin:0;font-size:13px;color:#64748b;">
          恢复正常前不会重复发送此类提醒。${tasksUrl ? `<a href="${escapeHtml(tasksUrl)}" style="color:#2563eb;text-decoration:none;">查看任务日志并手动重试 →</a>` : '请前往任务页面查看日志并重试。'}
        </p>
      </div>
    </body>
    </html>
  `

  const text = `${subject}\n\n最近错误：${input.errorMessage}\n恢复正常前不会重复提醒。${tasksUrl ? `\n任务页：${tasksUrl}` : ''}`

  await sendViaResendApi({
    ...addresses,
    subject,
    html,
    text,
  })
  return true
}
