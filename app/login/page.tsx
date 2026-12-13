'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Newspaper } from 'lucide-react'

export default function LoginPage() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })

    setLoading(false)

    if (res.ok) {
      router.push('/')
      router.refresh()
    } else {
      setError('密码错误')
    }
  }

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-4">
      <div className="bg-white border border-stone-200/90 rounded-2xl shadow-sm p-8 w-full max-w-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-stone-900 text-[#faf8f4] flex items-center justify-center mx-auto shadow-xs">
            <Newspaper size={20} />
          </div>
          <h1 className="font-editorial text-2xl font-bold text-stone-950 tracking-tight">
            Paperboy
          </h1>
          <p className="text-xs text-stone-500">个人资讯与论文简报台</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1.5">管理密码</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-stone-200 rounded-xl bg-[#faf8f4]/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-800"
              placeholder="请输入管理密码"
              required
              autoFocus
            />
          </div>

          {error && <div className="text-red-700 text-xs text-center">{error}</div>}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-stone-900 text-[#faf8f4] text-sm font-medium py-2.5 rounded-xl hover:bg-stone-800 disabled:opacity-50 transition-colors"
          >
            {loading ? '登录中...' : '登录'}
          </button>
        </form>
      </div>
    </div>
  )
}
