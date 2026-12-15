import { Activity, Cloud, CloudOff, Database, Footprints, LoaderCircle, LogOut, Moon } from 'lucide-react'
import type { PageKey } from '@/types/health'
import { useAuth } from '@/hooks/useAuth'
import { useHealth } from '@/hooks/useHealthData'

const pages = [
  { key: 'running' as const, label: '跑步档案', icon: Footprints },
  { key: 'sleep' as const, label: '睡眠记录', icon: Moon },
  { key: 'data' as const, label: '数据管理', icon: Database },
]

export function AppShell({ page, onPageChange, children }: { page: PageKey; onPageChange: (page: PageKey) => void; children: React.ReactNode }) {
  const { runs, sleepDays, lastSaved, lastSynced, syncStatus, syncError, pendingCount, syncNow } = useHealth()
  const { username, logout } = useAuth()
  const syncing = syncStatus === 'syncing'
  const online = syncStatus === 'synced'
  const SyncIcon = syncing ? LoaderCircle : online ? Cloud : CloudOff
  const syncLabel = syncing ? '正在同步' : online ? '云端已同步' : syncStatus === 'offline' ? '离线，等待联网' : '同步待重试'
  const navigation = (mobile = false) => (
    <nav className={mobile ? 'grid grid-cols-3 gap-2' : 'space-y-2'} aria-label="主要导航">
      {pages.map(({ key, label, icon: Icon }) => (
        <button key={key} type="button" className={mobile ? `mobile-nav-button ${page === key ? 'active' : ''}` : `nav-button ${page === key ? 'active' : ''}`} onClick={() => onPageChange(key)} aria-current={page === key ? 'page' : undefined}>
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
  const syncButton = (compact = false) => (
    <button
      type="button"
      className={compact ? 'flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring' : 'mt-3 flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-xs font-medium transition-colors hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-70'}
      onClick={() => void syncNow()}
      disabled={syncing}
      title={syncError ?? (pendingCount ? `${pendingCount} 条修改等待上传` : '立即检查云端更新')}
      aria-label={syncing ? '正在同步' : '立即同步'}
    >
      <SyncIcon className={`h-4 w-4 shrink-0 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
      {!compact && <span>{syncLabel}{pendingCount > 0 && ` · ${pendingCount} 条待同步`}</span>}
    </button>
  )

  return (
    <div className="min-h-dvh bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar px-5 py-7 lg:flex">
        <div className="flex items-center gap-3 px-2">
          <span className="brand-mark"><Activity className="h-5 w-5" /></span>
          <div>
            <p className="text-lg font-semibold tracking-tight">节律</p>
            <p className="text-xs text-muted-foreground">个人健康日志</p>
          </div>
        </div>
        <div className="mt-10">{navigation()}</div>
        <div className="mt-auto rounded-lg bg-sidebar-accent p-4 text-xs leading-5 text-sidebar-foreground">
          <div className="flex items-center gap-2 font-medium"><Cloud className="h-4 w-4" />设备缓存＋云端同步</div>
          <p className="mt-2 text-muted-foreground">{runs.length} 次跑步 · {sleepDays.length} 天睡眠</p>
          <p className="mt-1 text-muted-foreground">{lastSaved ? '本机修改已保存' : '记录已读取'}</p>
          {syncButton()}
          <div className="mt-3 flex items-center justify-between border-t border-sidebar-border pt-2">
            <span className="truncate text-muted-foreground" title={lastSynced ? `上次同步：${new Date(lastSynced).toLocaleString('zh-CN')}` : undefined}>{username}</span>
            <button type="button" className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => void logout()} aria-label="退出登录" title="退出登录"><LogOut className="h-4 w-4" /></button>
          </div>
        </div>
      </aside>
      <div className="lg:pl-60">
        <header className="border-b border-border bg-card px-4 py-4 lg:hidden">
          <div className="mb-4 flex items-center gap-2">
            <span className="brand-mark"><Activity className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1 truncate font-semibold">节律 · 个人健康日志</span>
            {syncButton(true)}
            <button type="button" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => void logout()} aria-label="退出登录"><LogOut className="h-4 w-4" /></button>
          </div>
          {navigation(true)}
          {!online && <p className={`mt-3 text-xs leading-5 ${syncStatus === 'error' ? 'text-destructive' : 'text-muted-foreground'}`} role="status">{syncLabel}{pendingCount > 0 && `，${pendingCount} 条修改已留在本机等待上传`}</p>}
        </header>
        <main className="mx-auto w-full max-w-[1480px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
          {children}
        </main>
      </div>
    </div>
  )
}
