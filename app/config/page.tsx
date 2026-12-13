import { requireAuth } from '@/lib/auth'
import ConfigTabs from './ConfigTabs'

export const dynamic = 'force-dynamic'

export default async function ConfigPage() {
  await requireAuth()

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">配置</h1>
      </header>

      <ConfigTabs />
    </div>
  )
}
