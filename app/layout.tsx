import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import Nav from './components/Nav'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'Paperboy',
  description: '个人 AI 资讯与 arXiv 论文简报台：平时静默沉淀，重大合并提醒',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="zh-CN"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-screen flex flex-col md:flex-row bg-[#faf8f4] text-stone-900">
        <Nav />
        <main className="flex-1 min-w-0 px-4 py-6 md:px-10 md:py-8 overflow-auto">
          {children}
        </main>
      </body>
    </html>
  )
}
