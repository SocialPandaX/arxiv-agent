'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BookOpen,
  Newspaper,
  FileText,
  History,
  Settings,
  LogOut,
} from 'lucide-react'

const LINKS = [
  { href: '/', label: '简报', icon: BookOpen },
  { href: '/news', label: '资讯', icon: Newspaper },
  { href: '/papers', label: '论文', icon: FileText },
  { href: '/tasks', label: '任务', icon: History },
  { href: '/config', label: '配置', icon: Settings },
]

export default function Nav() {
  const pathname = usePathname()

  if (pathname === '/login') return null

  async function handleLogout() {
    await fetch('/api/auth/login', { method: 'DELETE' })
    window.location.href = '/login'
  }

  return (
    <nav className="bg-slate-950 text-white w-full md:w-56 md:min-h-screen p-3 md:p-4 flex md:flex-col items-center md:items-stretch justify-between gap-2 shrink-0 border-b md:border-b-0 md:border-r border-slate-800">
      <div className="flex md:flex-col items-center md:items-stretch gap-3 md:gap-6 flex-1 min-w-0">
        <Link href="/" className="px-2 shrink-0">
          <div className="text-lg font-bold tracking-tight">Paperboy</div>
          <p className="hidden md:block text-[11px] text-slate-400 mt-0.5">
            静默沉淀 · 重大提醒
          </p>
        </Link>

        <div className="flex md:flex-col gap-1 overflow-x-auto">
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
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-slate-800 text-white font-medium'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon size={17} />
                {link.label}
              </Link>
            )
          })}
        </div>
      </div>

      <button
        onClick={handleLogout}
        className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-400 hover:text-white hover:bg-slate-900 rounded-lg transition-colors shrink-0"
      >
        <LogOut size={17} />
        <span className="hidden md:inline">退出登录</span>
      </button>
    </nav>
  )
}
