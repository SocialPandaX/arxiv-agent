import { requireAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import type { Paper } from '@/types'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, ExternalLink } from 'lucide-react'
import AnalyzeButton from './AnalyzeButton'
import MarkdownContent from './MarkdownContent'
import PaperMetaControls from './PaperMetaControls'

export default async function PaperDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAuth()
  const { id } = await params

  const paper: Paper | null = await prisma.paper.findUnique({ where: { arxivId: id } })
  if (!paper) notFound()

  const pubDate = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(paper.publishedAt)

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <header className="space-y-3 pb-5 border-b border-stone-200/90">
        <Link
          href="/papers"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900 transition-colors"
        >
          <ArrowLeft size={14} />
          返回论文库
        </Link>
        <h1 className="font-editorial text-2xl md:text-3xl font-bold text-stone-950 leading-snug">
          {paper.title}
        </h1>
        <p className="text-sm text-stone-600">{paper.authors}</p>
        <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
          <span className="font-mono px-2 py-0.5 rounded bg-stone-200/70 text-stone-700">
            arXiv:{paper.arxivId}
          </span>
          <span className="tabular-nums">发布于 {pubDate}</span>
          {paper.categories && (
            <span className="font-mono text-stone-500">{paper.categories}</span>
          )}
        </div>
      </header>

      <PaperMetaControls
        arxivId={paper.arxivId}
        initialAiImportance={paper.aiImportance}
        initialOverride={paper.importanceOverride}
        initialRule={paper.importanceRule}
        initialReason={paper.importanceReason}
        initialNote={paper.overrideNote}
        initialRead={paper.isRead}
        initialStarred={paper.isStarred}
      />

      <div className="flex flex-wrap gap-2.5">
        <a
          href={`https://arxiv.org/abs/${paper.arxivId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-stone-200 rounded-xl text-sm text-stone-700 hover:bg-stone-100 transition-colors"
        >
          查看 arXiv
          <ExternalLink size={13} />
        </a>
        <a
          href={paper.pdfUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-stone-200 rounded-xl text-sm text-stone-700 hover:bg-stone-100 transition-colors"
        >
          下载 PDF
          <ExternalLink size={13} />
        </a>
        <AnalyzeButton arxivId={paper.arxivId} status={paper.status} />
      </div>

      <section className="bg-white border border-stone-200/90 rounded-2xl shadow-xs p-6 md:p-7">
        <h2 className="font-editorial text-lg font-semibold text-stone-950 mb-3">中文摘要总结</h2>
        {paper.summaryZh ? (
          <MarkdownContent content={paper.summaryZh} />
        ) : (
          <p className="text-sm text-stone-500">暂无总结</p>
        )}
      </section>

      <section className="bg-white border border-stone-200/90 rounded-2xl shadow-xs p-6 md:p-7">
        <h2 className="font-editorial text-lg font-semibold text-stone-950 mb-3">原始摘要</h2>
        <p className="text-sm text-stone-700 leading-7 whitespace-pre-line">{paper.summary}</p>
      </section>

      {paper.fullAnalysis && (
        <section className="bg-white border border-stone-200/90 rounded-2xl shadow-xs p-6 md:p-7">
          <h2 className="font-editorial text-lg font-semibold text-stone-950 mb-3">完整论文分析</h2>
          <MarkdownContent content={paper.fullAnalysis} />
        </section>
      )}
    </div>
  )
}
