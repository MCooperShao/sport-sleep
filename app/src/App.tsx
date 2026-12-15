import { lazy, Suspense, useEffect, useState } from 'react'
import { Toaster } from 'sonner'
import { AuthProvider, useAuth } from '@/hooks/useAuth'
import { HealthProvider, useHealth } from '@/hooks/useHealthData'
import { PreferencesProvider } from '@/hooks/usePreferences'
import { AppShell } from '@/components/AppShell'
import { LoginPage } from '@/components/LoginPage'
import type { PageKey } from '@/types/health'
import './App.css'

const RunningPage = lazy(() => import('@/pages/RunningPage').then((module) => ({ default: module.RunningPage })))
const SleepPage = lazy(() => import('@/pages/SleepPage').then((module) => ({ default: module.SleepPage })))
const DataPage = lazy(() => import('@/pages/DataPage').then((module) => ({ default: module.DataPage })))

function Dashboard() {
  const [page, setPage] = useState<PageKey>('running')
  const { loading } = useHealth()
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [page])
  if (loading) return <div className="center-state"><span className="loading-mark" /><p>正在整理你的健康记录…</p></div>
  return (
    <AppShell page={page} onPageChange={setPage}>
      <Suspense fallback={<div className="center-state min-h-80"><span className="loading-mark" /><p>正在加载页面…</p></div>}>
        {page === 'running' ? <RunningPage /> : page === 'sleep' ? <SleepPage /> : <DataPage />}
      </Suspense>
    </AppShell>
  )
}

function ProtectedApp() {
  const { loading, authenticated } = useAuth()
  if (loading) return <div className="center-state"><span className="loading-mark" /><p>正在检查登录状态…</p></div>
  if (!authenticated) return <LoginPage />
  return <PreferencesProvider><HealthProvider><Dashboard /></HealthProvider></PreferencesProvider>
}

export default function App() {
  return <AuthProvider><ProtectedApp /><Toaster position="top-center" closeButton /></AuthProvider>
}
