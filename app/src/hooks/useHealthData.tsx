import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { ApiError, importRequest, pullRequest, pushRequest, type SyncChange, type SyncChangeInput } from '@/lib/api'
import type { HealthData, HealthMetadata, RunRecord, SleepRecord } from '@/types/health'

const LEGACY_STORAGE_KEY = 'rhythm-health-data-v1'
const CACHE_PREFIX = 'rhythm-health-data-v2:'
const META_PREFIX = 'rhythm-sync-meta-v2:'
const PUSH_BATCH_SIZE = 100

export type SyncStatus = 'syncing' | 'synced' | 'offline' | 'error'

interface SyncMetadata {
  cursor: number
  pending: SyncChangeInput[]
  migrated: boolean
  lastSynced: string | null
}

interface HealthContextValue {
  runs: RunRecord[]
  sleepDays: SleepRecord[]
  metadata: HealthMetadata | null
  loading: boolean
  lastSaved: string | null
  lastSynced: string | null
  syncStatus: SyncStatus
  syncError: string | null
  pendingCount: number
  syncNow: () => Promise<void>
  upsertRun: (record: RunRecord) => void
  deleteRun: (id: string) => void
  upsertSleep: (record: SleepRecord) => void
  deleteSleep: (id: string) => void
  importData: (data: HealthData, replaceAll?: boolean) => Promise<void>
}

const HealthContext = createContext<HealthContextValue | null>(null)
const emptyData = (): HealthData => ({ runs: [], sleepDays: [] })
const emptyMeta = (): SyncMetadata => ({ cursor: 0, pending: [], migrated: false, lastSynced: null })

function validData(data: unknown): data is HealthData {
  if (!data || typeof data !== 'object') return false
  const candidate = data as HealthData
  return Array.isArray(candidate.runs) && Array.isArray(candidate.sleepDays)
}

function readCache(username: string): HealthData {
  const stored = localStorage.getItem(`${CACHE_PREFIX}${username}`)
  if (!stored) return emptyData()
  const parsed: unknown = JSON.parse(stored)
  if (!validData(parsed)) throw new Error('设备缓存格式不正确')
  return parsed
}

function readMeta(username: string): SyncMetadata {
  const stored = localStorage.getItem(`${META_PREFIX}${username}`)
  if (!stored) return emptyMeta()
  const parsed = JSON.parse(stored) as Partial<SyncMetadata>
  const pending = Array.isArray(parsed.pending) ? parsed.pending.filter((change) =>
    change && (change.kind === 'run' || change.kind === 'sleep') && typeof change.id === 'string' &&
    typeof change.deleted === 'boolean' && (change.deleted || Boolean(change.record)),
  ) : []
  return {
    cursor: Number.isSafeInteger(parsed.cursor) && Number(parsed.cursor) >= 0 ? Number(parsed.cursor) : 0,
    pending,
    migrated: Boolean(parsed.migrated),
    lastSynced: typeof parsed.lastSynced === 'string' ? parsed.lastSynced : null,
  }
}

function upsert<T extends { id: string }>(records: T[], record: T): T[] {
  const exists = records.some((item) => item.id === record.id)
  return exists ? records.map((item) => item.id === record.id ? record : item) : [record, ...records]
}

export function HealthProvider({ children }: { children: ReactNode }) {
  const { username } = useAuth()
  const [runs, setRuns] = useState<RunRecord[]>([])
  const [sleepDays, setSleepDays] = useState<SleepRecord[]>([])
  const [metadata, setMetadata] = useState<HealthMetadata | null>(null)
  const [loading, setLoading] = useState(true)
  const [lastSaved, setLastSaved] = useState<string | null>(null)
  const [lastSynced, setLastSynced] = useState<string | null>(null)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('syncing')
  const [syncError, setSyncError] = useState<string | null>(null)
  const [pending, setPending] = useState<SyncChangeInput[]>([])
  const dataRef = useRef<HealthData>(emptyData())
  const metaRef = useRef<SyncMetadata>(emptyMeta())
  const syncTask = useRef<Promise<void> | null>(null)

  const commitData = useCallback((data: HealthData) => {
    dataRef.current = data
    setRuns(data.runs)
    setSleepDays(data.sleepDays)
    setMetadata(data.metadata ?? null)
  }, [])

  const persistLocal = useCallback(() => {
    try {
      localStorage.setItem(`${CACHE_PREFIX}${username}`, JSON.stringify(dataRef.current))
      localStorage.setItem(`${META_PREFIX}${username}`, JSON.stringify(metaRef.current))
      setLastSaved(new Date().toISOString())
    } catch {
      setSyncError('设备缓存写入失败，请立即导出备份并检查浏览器存储空间。')
      setSyncStatus((current) => current === 'syncing' ? current : 'error')
    }
  }, [username])

  const applyRemoteChanges = useCallback((changes: SyncChange[]) => {
    const runMap = new Map(dataRef.current.runs.map((record) => [record.id, record]))
    const sleepMap = new Map(dataRef.current.sleepDays.map((record) => [record.id, record]))
    const apply = (change: SyncChangeInput | SyncChange) => {
      const target = change.kind === 'run' ? runMap : sleepMap
      if (change.deleted) target.delete(change.id)
      else if (change.record) target.set(change.id, change.record as never)
    }
    changes.forEach(apply)
    // 本地离线修改尚未收到服务器确认前，始终保留在页面上。
    metaRef.current.pending.forEach(apply)
    commitData({
      metadata: dataRef.current.metadata,
      runs: Array.from(runMap.values()),
      sleepDays: Array.from(sleepMap.values()),
    })
  }, [commitData])

  const synchronize = useCallback((): Promise<void> => {
    if (syncTask.current) return syncTask.current
    const task = Promise.resolve().then(async () => {
      if (!navigator.onLine) {
        setSyncStatus('offline')
        return
      }
      setSyncStatus('syncing')
      setSyncError(null)
      try {
        const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY)
        if (!metaRef.current.migrated && legacyRaw) {
          const legacy: unknown = JSON.parse(legacyRaw)
          if (!validData(legacy)) throw new Error('旧版本地数据格式不正确，原数据仍保留，请先导出备份。')
          const probe = await pullRequest(0)
          // 只有全新账号才自动迁移旧浏览器数据；已有云端数据时绝不覆盖。
          if (probe.serverRevision === 0) await importRequest(legacy, true)
          metaRef.current.migrated = true
          metaRef.current.cursor = 0
          localStorage.removeItem(LEGACY_STORAGE_KEY)
          persistLocal()
        } else if (!legacyRaw) {
          metaRef.current.migrated = true
        }

        // 编辑可能发生在等待网络期间，因此每轮都重新读取 pending。
        do {
          while (metaRef.current.pending.length > 0) {
            const batch = metaRef.current.pending.slice(0, PUSH_BATCH_SIZE)
            await pushRequest(batch)
            // 只移除已确认的那一批；同一记录的新修改会作为新对象保留下来。
            metaRef.current.pending = metaRef.current.pending.filter((change) => !batch.includes(change))
            setPending(metaRef.current.pending)
            persistLocal()
          }

          let hasMore = false
          do {
            const response = await pullRequest(metaRef.current.cursor)
            applyRemoteChanges(response.changes)
            metaRef.current.cursor = response.nextCursor
            hasMore = response.hasMore
            persistLocal()
          } while (hasMore)
        } while (metaRef.current.pending.length > 0)

        const syncedAt = new Date().toISOString()
        metaRef.current.lastSynced = syncedAt
        setLastSynced(syncedAt)
        setSyncStatus('synced')
        persistLocal()
      } catch (reason) {
        const network = reason instanceof ApiError && reason.code === 'NETWORK_ERROR'
        setSyncStatus(network ? 'offline' : 'error')
        setSyncError(reason instanceof Error ? reason.message : '同步失败，本机记录仍然保留')
      }
    })
    syncTask.current = task
    void task.finally(() => {
      if (syncTask.current === task) syncTask.current = null
    })
    return task
  }, [applyRemoteChanges, persistLocal])

  useEffect(() => {
    let active = true
    try {
      const cached = readCache(username)
      const meta = readMeta(username)
      dataRef.current = cached
      metaRef.current = meta
      commitData(cached)
      setPending(meta.pending)
      setLastSynced(meta.lastSynced)
    } catch (reason) {
      dataRef.current = emptyData()
      metaRef.current = emptyMeta()
      commitData(dataRef.current)
      setPending([])
      setSyncStatus('error')
      setSyncError(`${reason instanceof Error ? reason.message : '设备缓存读取失败'}；正在尝试从服务器恢复。`)
    } finally {
      if (active) setLoading(false)
    }
    void synchronize()
    const interval = window.setInterval(() => void synchronize(), 20000)
    const online = () => void synchronize()
    const offline = () => setSyncStatus('offline')
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    }
  }, [commitData, synchronize, username])

  const queueChange = useCallback((change: SyncChangeInput) => {
    metaRef.current.pending = [
      ...metaRef.current.pending.filter((item) => item.kind !== change.kind || item.id !== change.id),
      change,
    ]
    setPending(metaRef.current.pending)
    persistLocal()
    void synchronize()
  }, [persistLocal, synchronize])

  const upsertRun = useCallback((record: RunRecord) => {
    commitData({ ...dataRef.current, runs: upsert(dataRef.current.runs, record) })
    queueChange({ kind: 'run', id: record.id, deleted: false, record })
  }, [commitData, queueChange])

  const deleteRun = useCallback((id: string) => {
    commitData({ ...dataRef.current, runs: dataRef.current.runs.filter((item) => item.id !== id) })
    queueChange({ kind: 'run', id, deleted: true })
  }, [commitData, queueChange])

  const upsertSleep = useCallback((record: SleepRecord) => {
    commitData({ ...dataRef.current, sleepDays: upsert(dataRef.current.sleepDays, record) })
    queueChange({ kind: 'sleep', id: record.id, deleted: false, record })
  }, [commitData, queueChange])

  const deleteSleep = useCallback((id: string) => {
    commitData({ ...dataRef.current, sleepDays: dataRef.current.sleepDays.filter((item) => item.id !== id) })
    queueChange({ kind: 'sleep', id, deleted: true })
  }, [commitData, queueChange])

  const importData = useCallback(async (data: HealthData, replaceAll = true) => {
    if (syncTask.current) await syncTask.current
    setSyncStatus('syncing')
    setSyncError(null)
    try {
      await importRequest(data, replaceAll)
      metaRef.current = { cursor: 0, pending: [], migrated: true, lastSynced: null }
      setPending([])
      commitData({ runs: data.runs, sleepDays: data.sleepDays, metadata: data.metadata })
      persistLocal()
      await synchronize()
    } catch (reason) {
      setSyncStatus(reason instanceof ApiError && reason.code === 'NETWORK_ERROR' ? 'offline' : 'error')
      setSyncError(reason instanceof Error ? reason.message : '备份导入失败')
      throw reason
    }
  }, [commitData, persistLocal, synchronize])

  return <HealthContext.Provider value={{
    runs, sleepDays, metadata, loading, lastSaved, lastSynced, syncStatus, syncError,
    pendingCount: pending.length, syncNow: synchronize,
    upsertRun, deleteRun, upsertSleep, deleteSleep, importData,
  }}>
    {children}
  </HealthContext.Provider>
}

export function useHealth(): HealthContextValue {
  const context = useContext(HealthContext)
  if (!context) throw new Error('useHealth 必须在 HealthProvider 内使用')
  return context
}

export function parseHealthBackup(text: string): HealthData {
  const data = JSON.parse(text)
  if (!validData(data)) throw new Error('备份必须包含 runs 和 sleepDays 两组记录')
  const validRun = data.runs.every((item: RunRecord) => item.id && item.date && Number(item.distanceKm) >= 0 && Number(item.durationSec) >= 0)
  const validSleep = data.sleepDays.every((item: SleepRecord) => item.id && item.date)
  if (!validRun || !validSleep) throw new Error('备份中有缺少关键字段的记录')
  return data
}
