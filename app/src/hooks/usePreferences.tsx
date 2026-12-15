import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { getPreferencesRequest, putPreferencesRequest } from '@/lib/api'
import { DEFAULT_PREFERENCES, normalizePreferences, validSleepPreferences, type AppPreferences } from '@/lib/sleepPreferences'

const CACHE_PREFIX = 'rhythm-preferences-v1:'

interface PreferencesContextValue {
  preferences: AppPreferences
  loading: boolean
  saving: boolean
  error: string | null
  savePreferences: (preferences: AppPreferences) => Promise<void>
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

function cachedPreferences(username: string): AppPreferences {
  try {
    const stored = localStorage.getItem(`${CACHE_PREFIX}${username}`)
    return stored ? normalizePreferences(JSON.parse(stored)) : DEFAULT_PREFERENCES
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { username } = useAuth()
  const [preferences, setPreferences] = useState<AppPreferences>(() => cachedPreferences(username))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const savingRef = useRef(false)

  const applyPreferences = useCallback((value: AppPreferences) => {
    setPreferences(value)
    try { localStorage.setItem(`${CACHE_PREFIX}${username}`, JSON.stringify(value)) } catch { /* 云端设置仍然有效 */ }
  }, [username])

  useEffect(() => {
    let active = true
    applyPreferences(cachedPreferences(username))
    const refresh = async (initial = false) => {
      if (savingRef.current) return
      try {
        const remote = normalizePreferences(await getPreferencesRequest())
        if (active && !savingRef.current) {
          applyPreferences(remote)
          setError(null)
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : '作息设置暂时无法从服务器读取')
      } finally {
        if (active && initial) setLoading(false)
      }
    }
    void refresh(true)
    const interval = window.setInterval(() => void refresh(), 20000)
    const online = () => void refresh()
    window.addEventListener('online', online)
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('online', online)
    }
  }, [applyPreferences, username])

  const savePreferences = useCallback(async (next: AppPreferences) => {
    if (!validSleepPreferences(next.sleep)) throw new Error('请检查时间边界，确保早睡、晚睡、极晚按夜间顺序排列')
    const previous = preferences
    savingRef.current = true
    setSaving(true)
    setError(null)
    applyPreferences(next)
    try {
      const saved = normalizePreferences(await putPreferencesRequest(next))
      applyPreferences(saved)
    } catch (reason) {
      applyPreferences(previous)
      const message = reason instanceof Error ? reason.message : '作息设置保存失败'
      setError(message)
      throw reason
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }, [applyPreferences, preferences])

  return <PreferencesContext.Provider value={{ preferences, loading, saving, error, savePreferences }}>
    {children}
  </PreferencesContext.Provider>
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext)
  if (!context) throw new Error('usePreferences 必须在 PreferencesProvider 内使用')
  return context
}
