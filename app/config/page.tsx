import { requireAuth } from '@/lib/auth'
import ConfigTabs from './ConfigTabs'

export const dynamic = 'force-dynamic'

export default async function ConfigPage() {
  await requireAuth()

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <header className="pb-5 border-b border-stone-200/90">
        <h1 className="font-editorial text-3xl font-bold tracking-tight text-stone-950">
          统一配置
        </h1>
        <p className="text-sm text-stone-500 mt-1">
          管理全局合并邮件、三供应商文本与生图凭据、RSS 资讯源、arXiv 论文任务以及重大白名单提示词
        </p>
      </header>

      <ConfigTabs />
    </div>
  )
}
