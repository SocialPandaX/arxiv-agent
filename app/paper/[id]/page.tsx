import { requireAuth } from '@/lib/auth'
import prisma from '@/lib/db'
import type { Paper } from '@/types'
import { notFound } from 'next/navigation'
import Link from 'next/link'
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

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <Link href="/papers" className="text-sm text-slate-600 hover:text-slate-900">
          ← 返回论文库
        </Link>
        <h1 className="text-2xl font-bold mt-2 text-slate-900">{paper.title}</h1>
        <p className="text-slate-500 text-sm mt-1">{paper.authors}</p>
      </div>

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

      <div className="flex flex-wrap gap-3">
        <a
          href={`https://arxiv.org/abs/${paper.arxivId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="px-4 py-2 bg-white border border-slate-300 rounded-lg text-sm hover:bg-slate-50"
        >
          查看 arXiv
        </a>
        <a
          href={paper.pdfUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-4 py-2 bg-white border border-slate-300 rounded-lg text-sm hover:bg-slate-50"
        >
          下载 PDF
        </a>
        <AnalyzeButton arxivId={paper.arxivId} status={paper.status} />
      </div>

      <section className="bg-white border border-slate-200 rounded-xl shadow-xs p-6">
        <h2 className="text-lg font-semibold mb-3">中文摘要总结</h2>
        {paper.summaryZh ? (
          <MarkdownContent content={paper.summaryZh} />
        ) : (
          <p className="text-slate-500">暂无总结</p>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl shadow-xs p-6">
        <h2 className="text-lg font-semibold mb-3">原始摘要</h2>
        <p className="text-slate-700 leading-relaxed whitespace-pre-line">{paper.summary}</p>
      </section>

      {paper.fullAnalysis && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs p-6">
          <h2 className="text-lg font-semibold mb-3">完整论文分析</h2>
          <MarkdownContent content={paper.fullAnalysis} />
        </section>
      )}
    </div>
  )
}
