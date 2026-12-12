import { requireAuth } from '@/lib/auth'
import ConfigForm from './ConfigForm'
import RssSourceManager from './RssSourceManager'
import TaskManager from './TaskManager'
import PromptEditor from './PromptEditor'

export const dynamic = 'force-dynamic'

export default async function ConfigPage() {
  await requireAuth()

  return (
    <div className="space-y-10 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">统一配置</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          管理全局合并邮件、三供应商文本与生图凭据、RSS 资讯源、arXiv 论文任务以及重大白名单提示词
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">通知、模型与配图设置</h2>
        <ConfigForm />
      </section>

      <section className="border-t border-slate-200 pt-8">
        <RssSourceManager />
      </section>

      <section className="border-t border-slate-200 pt-8">
        <TaskManager />
      </section>

      <section className="border-t border-slate-200 pt-8 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">提示词与重大白名单</h2>
          <p className="text-xs text-slate-500 mt-1">
            自定义关注方向、资讯/论文 major 白名单条款（建议保留 N1/P1 编号格式以便严格校核）及摘要风格，保存后立即生效
          </p>
        </div>
        <PromptEditor />
      </section>
    </div>
  )
}
