'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BookOpen,
  Newspaper,
  FileText,
  Activity,
  SlidersHorizontal,
  LogOut,
} from 'lucide-react'

const LINKS = [
  { href: '/', label: '简报', desc: '汇总与补课', icon: BookOpen },
  { href: '/news', label: '资讯', desc: 'RSS 事件流', icon: Newspaper },
  { href: '/papers', label: '论文', desc: 'arXiv 追踪', icon: FileText },
  { href: '/tasks', label: '任务', desc: '运行与触发', icon: Activity },
  { href: '/config', label: '配置', desc: '模型与规则', icon: SlidersHorizontal },
]

export default function Nav() {
  const pathname = usePathname()

  if (pathname === '/login') return null

  async function handleLogout() {
    await fetch('/api/auth/login', { method: 'DELETE' })
    window.location.href = '/login'
  }

  return (
    <aside className="bg-[#f3efe7] text-stone-900 w-full md:w-60 md:min-h-screen px-4 py-3.5 md:px-5 md:py-7 flex md:flex-col items-center md:items-stretch justify-between gap-3 shrink-0 border-b md:border-b-0 md:border-r border-stone-200/90">
      <div className="flex md:flex-col items-center md:items-stretch gap-4 md:gap-8 flex-1 min-w-0">
        <Link href="/" className="group block shrink-0 md:pb-5 md:border-b md:border-stone-200/90">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-stone-900 text-[#faf8f4] flex items-center justify-center shadow-xs shrink-0">
              <Newspaper size={16} />
            </span>
            <div>
              <div className="font-editorial text-lg font-bold tracking-tight leading-none text-stone-950">
                Paperboy
              </div>
              <div className="hidden md:flex items-center gap-2 text-[11px] text-stone-500 mt-1.5">
                <span>静默沉淀</span>
                <span className="w-px h-2.5 bg-stone-300" aria-hidden="true" />
                <span>重大提醒</span>
              </div>
            </div>
          </div>
        </Link>

        <nav className="flex md:flex-col gap-1 overflow-x-auto no-scrollbar">
          {LINKS.map((link) => {
            const Icon = link.icon
            const active =
              link.href === '/'
                ? pathname === '/'
                : pathname === link.href || pathname.startsWith(link.href + '/')
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm whitespace-nowrap transition-all ${
                  active
                    ? 'bg-stone-900 text-[#faf8f4] shadow-xs'
                    : 'text-stone-600 hover:bg-stone-200/65 hover:text-stone-950'
                }`}
              >
                <Icon size={17} className={active ? 'text-[#faf8f4]' : 'text-stone-500'} />
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="font-medium">{link.label}</span>
                  <span
                    className={`hidden md:inline text-[11px] ${
                      active ? 'text-stone-300' : 'text-stone-400'
                    }`}
                  >
                    {link.desc}
                  </span>
                </div>
              </Link>
            )
          })}
        </nav>
      </div>

      <div className="md:pt-4 md:border-t md:border-stone-200/90 shrink-0">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-stone-500 hover:text-stone-900 hover:bg-stone-200/65 rounded-xl transition-colors"
        >
          <LogOut size={16} />
          <span className="hidden md:inline">退出登录</span>
        </button>
      </div>
    </aside>
  )
}
