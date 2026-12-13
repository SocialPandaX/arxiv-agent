'use client'

import { useState } from 'react'
import { FileText, Mail, Newspaper, ScrollText } from 'lucide-react'
import ConfigForm from './ConfigForm'
import RssSourceManager from './RssSourceManager'
import TaskManager from './TaskManager'
import PromptEditor from './PromptEditor'

type TabKey = 'general' | 'rss' | 'arxiv' | 'prompts'

const TABS: Array<{ key: TabKey; label: string; icon: typeof Mail }> = [
  { key: 'general', label: '通知与模型', icon: Mail },
  { key: 'rss', label: 'RSS 源', icon: Newspaper },
  { key: 'arxiv', label: 'arXiv 任务', icon: FileText },
  { key: 'prompts', label: '提示词与白名单', icon: ScrollText },
]

export default function ConfigTabs() {
  const [tab, setTab] = useState<TabKey>('general')

  return (
    <div className="space-y-6">
      <div className="bg-white border border-gray-200 rounded-xl p-1 shadow-xs inline-flex flex-wrap gap-1">
        {TABS.map((item) => {
          const Icon = item.icon
          const active = tab === item.key
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
              }`}
            >
              <Icon size={14} />
              {item.label}
            </button>
          )
        })}
      </div>

      <div>
        {tab === 'general' && <ConfigForm />}
        {tab === 'rss' && <RssSourceManager />}
        {tab === 'arxiv' && <TaskManager />}
        {tab === 'prompts' && <PromptEditor />}
      </div>
    </div>
  )
}
