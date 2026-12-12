import { XMLParser } from 'fast-xml-parser'

export interface ParsedRssItem {
  guidOrLink: string
  title: string
  link: string
  description: string
  content: string
  pubDate?: Date
}

export interface ParsedRssFeed {
  title: string
  link: string
  items: ParsedRssItem[]
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  parseTagValue: false,
  cdataPropName: '__cdata',
})

function textOf(node: unknown): string {
  if (typeof node === 'string') return node
  if (typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''
  const record = node as Record<string, unknown>
  if (typeof record.__cdata === 'string') return record.__cdata
  if (typeof record['#text'] === 'string') return record['#text']
  return ''
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

export function stripHtmlToText(raw: string): string {
  if (!raw) return ''
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, '\n')
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const cleanLabel = label.replace(/<[^>]+>/g, '').trim()
      const safeHref = /^https?:\/\//i.test(href) ? href.trim() : ''
      if (safeHref && cleanLabel && cleanLabel !== safeHref) {
        return `${cleanLabel} (${safeHref})`
      }
      return cleanLabel || safeHref
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

function parseDateValue(raw: string): Date | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const ms = Date.parse(trimmed)
  if (!Number.isFinite(ms)) return undefined
  return new Date(ms)
}

function extractAtomLink(linkNode: unknown): string {
  const links = asArray(linkNode)
  for (const entry of links) {
    if (typeof entry === 'string' && entry.trim()) return entry.trim()
    if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>
      const rel = typeof rec['@_rel'] === 'string' ? rec['@_rel'] : 'alternate'
      const href = typeof rec['@_href'] === 'string' ? rec['@_href'].trim() : ''
      if (href && rel === 'alternate') return href
    }
  }
  const first = links[0]
  if (first && typeof first === 'object') {
    const href = (first as Record<string, unknown>)['@_href']
    if (typeof href === 'string') return href.trim()
  }
  return ''
}

/** 兼容 RSS 2.0、RDF 与 Atom 格式解析。 */
export function parseRssXml(xmlText: string, feedUrl: string): ParsedRssFeed {
  const parsed = xmlParser.parse(xmlText) as Record<string, unknown>

  const rssChannel = (parsed.rss as { channel?: Record<string, unknown> } | undefined)?.channel
  const rdfRoot = parsed['rdf:RDF'] as { channel?: Record<string, unknown>; item?: unknown } | undefined
  if (rssChannel || rdfRoot) {
    const channel = rssChannel || rdfRoot?.channel || {}
    const rawItems = asArray((rssChannel ? rssChannel.item : rdfRoot?.item) as Record<string, unknown> | Record<string, unknown>[])
    const items: ParsedRssItem[] = rawItems.slice(0, 30).map((item) => {
      const title = stripHtmlToText(textOf(item.title)) || '无标题'
      const link = textOf(item.link).trim()
      const guid = textOf(item.guid).trim()
      const rawDesc = textOf(item.description)
      const rawContent = textOf(item['content:encoded']) || textOf(item.content) || rawDesc
      const description = stripHtmlToText(rawDesc)
      const content = stripHtmlToText(rawContent) || description
      const pubDate = parseDateValue(textOf(item.pubDate) || textOf(item['dc:date']) || textOf(item.updated))
      const guidOrLink = guid || link || `${title}:${pubDate?.toISOString() || 'nodate'}`
      return {
        guidOrLink,
        title,
        link: link || feedUrl,
        description,
        content,
        pubDate,
      }
    })
    return {
      title: stripHtmlToText(textOf(channel.title)) || feedUrl,
      link: textOf(channel.link).trim() || feedUrl,
      items,
    }
  }

  const atomFeed = parsed.feed as Record<string, unknown> | undefined
  if (atomFeed) {
    const rawEntries = asArray(atomFeed.entry as Record<string, unknown> | Record<string, unknown>[])
    const items: ParsedRssItem[] = rawEntries.slice(0, 30).map((entry) => {
      const title = stripHtmlToText(textOf(entry.title)) || '无标题'
      const link = extractAtomLink(entry.link)
      const id = textOf(entry.id).trim()
      const rawSummary = textOf(entry.summary)
      const rawContent = textOf(entry.content) || rawSummary
      const description = stripHtmlToText(rawSummary)
      const content = stripHtmlToText(rawContent) || description
      const pubDate = parseDateValue(textOf(entry.published) || textOf(entry.updated))
      const guidOrLink = id || link || `${title}:${pubDate?.toISOString() || 'nodate'}`
      return {
        guidOrLink,
        title,
        link: link || feedUrl,
        description,
        content,
        pubDate,
      }
    })
    return {
      title: stripHtmlToText(textOf(atomFeed.title)) || feedUrl,
      link: extractAtomLink(atomFeed.link) || feedUrl,
      items,
    }
  }

  return { title: feedUrl, link: feedUrl, items: [] }
}

/**
 * 过滤候选 RSS 条目。开启 filterRecentOnly 时保留最近 28 小时内有有效发布时间的条目
 * （相比 24 小时预留 4 小时缓冲，避免 Cron 轻度偏移漏掉当日晚报；数据库唯一约束兜底去重）。
 */
export function filterRecentRssItems(
  items: ParsedRssItem[],
  maxItems: number,
  filterRecentOnly: boolean,
  nowMs = Date.now(),
  maxAgeHours = 28
): ParsedRssItem[] {
  const limit = Math.max(1, maxItems)
  if (!filterRecentOnly) return items.slice(0, limit)
  const cutoff = nowMs - maxAgeHours * 60 * 60 * 1000
  return items
    .filter((item) => {
      if (!item.pubDate) return false
      const t = item.pubDate.getTime()
      return Number.isFinite(t) && t >= cutoff && t <= nowMs + 24 * 60 * 60 * 1000
    })
    .slice(0, limit)
}

export async function fetchRssFeed(
  url: string,
  options?: { timeoutMs?: number; fetchImpl?: typeof fetch }
): Promise<ParsedRssFeed> {
  const fetchFn = options?.fetchImpl ?? fetch
  const response = await fetchFn(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; Paperboy/2.0)',
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(options?.timeoutMs ?? 25_000),
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch RSS (${url}): HTTP ${response.status} ${response.statusText}`)
  }

  const xmlText = await response.text()
  return parseRssXml(xmlText, url)
}
