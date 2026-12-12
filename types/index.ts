export type ImportanceLevel = 'major' | 'notable' | 'normal'
export type ModelProvider = 'cloudflare' | 'moss' | 'openai-compatible'
export type RssSourceMode = 'digest' | 'article'
export type DigestType = 'daily' | 'weekly' | 'custom'
export type TrackedJobName = 'arxiv-check' | 'rss-check' | 'digest-and-notify'

export interface Paper {
  id: string
  arxivId: string
  title: string
  authors: string
  summary: string
  pdfUrl: string
  publishedAt: Date
  categories: string
  status: string
  summaryZh: string | null
  fullAnalysis: string | null
  taskId: string | null
  aiImportance: string
  importanceOverride: string | null
  importanceRule: string | null
  importanceReason: string | null
  overrideNote: string | null
  overrideAt: Date | null
  isRead: boolean
  isStarred: boolean
  digestedAt: Date | null
  alertedAt: Date | null
  digestId: string | null
  createdAt: Date
  updatedAt: Date
}

export interface RssSource {
  id: string
  name: string
  url: string
  mode: string
  maxItems: number
  filterRecentOnly: boolean
  enabled: boolean
  textProvider: string | null
  textModel: string | null
  textBaseUrl: string | null
  textApiKeyEnc: string | null
  aiContextWindow: number | null
  aiMaxTokens: number | null
  aiTemperature: number | null
  textParams: unknown
  systemPrompt: string | null
  userPromptTemplate: string | null
  createdAt: Date
  updatedAt: Date
}

export interface RssEntry {
  id: string
  sourceId: string
  guidOrLink: string
  title: string
  link: string
  publishedAt: Date
  rawContent: string | null
  truncated: boolean
  modelUsed: string | null
  createdAt: Date
}

export interface NewsItem {
  id: string
  entryId: string
  sourceId: string
  title: string
  category: string
  summary: string
  url: string
  publishedAt: Date
  eventFingerprint: string | null
  aiImportance: string
  importanceOverride: string | null
  importanceRule: string | null
  importanceReason: string | null
  overrideNote: string | null
  overrideAt: Date | null
  isRead: boolean
  isStarred: boolean
  digestedAt: Date | null
  alertedAt: Date | null
  suppressedReason: string | null
  digestId: string | null
  createdAt: Date
  updatedAt: Date
}

export interface DigestHighlightItem {
  kind: 'news' | 'paper'
  id: string
  arxivId?: string
  title: string
  summary: string
  sourceLabel: string
  category?: string
  url: string
  publishedAt: string
  importance: ImportanceLevel
  rule?: string | null
  reason?: string | null
  suppressedReason?: string | null
}

export interface DigestSnapshot {
  counts: {
    newsTotal: number
    newsMajor: number
    newsNotable: number
    papersTotal: number
    papersMajor: number
    papersNotable: number
    suppressedMajorNews: number
    emailMajorShown: number
    emailMajorOverflow: number
  }
  majorItems: DigestHighlightItem[]
  notableItems: DigestHighlightItem[]
  normalItems?: DigestHighlightItem[]
  fallbackNormalUsed?: boolean
  healthSummary?: string
  models?: {
    summaryModel: string
    imageModel: string
  }
}

export interface Digest {
  id: string
  type: string
  title: string
  periodStart: Date
  periodEnd: Date
  overview: string
  contentJson: unknown
  emailSent: boolean
  emailSentAt: Date | null
  hadImage: boolean
  createdAt: Date
}

export interface JobHealthState {
  job: TrackedJobName
  consecutiveFailures: number
  lastStatus: 'success' | 'failure' | 'idle'
  lastSuccessAt?: string
  lastFailureAt?: string
  lastError?: string
  alertedForCurrentStreak: boolean
}

export interface Config {
  id: string
  key: string
  value: string
  updatedAt: Date
}

export interface TaskLog {
  id: string
  taskType: string
  status: string
  message: string | null
  meta: unknown
  createdAt: Date
}
