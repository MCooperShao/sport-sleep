import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { authStorage, loginRequest, logoutRequest, meRequest, registerRequest, type RegisterInput } from '@/lib/api'

interface AuthContextValue {
  loading: boolean
  authenticated: boolean
  username: string
  login: (username: string, password: string) => Promise<void>
  register: (input: RegisterInput) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(() => Boolean(authStorage.token()))
  const [username, setUsername] = useState(() => authStorage.token() ? authStorage.username() ?? '' : '')

  useEffect(() => {
    const token = authStorage.token()
    if (token) {
      meRequest()
        .then((result) => {
          authStorage.save(token, result.user)
          setUsername(result.user)
        })
        .catch((reason) => {
          if (reason?.code !== 'NETWORK_ERROR') authStorage.clear()
          if (reason?.code !== 'NETWORK_ERROR') setUsername('')
        })
        .finally(() => setLoading(false))
    }
    const expired = () => setUsername('')
    window.addEventListener('rhythm-auth-expired', expired)
    return () => window.removeEventListener('rhythm-auth-expired', expired)
  }, [])

  const login = useCallback(async (name: string, password: string) => {
    await loginRequest(name.trim(), password)
    setUsername(name.trim())
  }, [])

  const register = useCallback(async (input: RegisterInput) => {
    const result = await registerRequest({ ...input, username: input.username.trim(), email: input.email.trim() })
    setUsername(result.user.username)
  }, [])

  const logout = useCallback(async () => {
    try { await logoutRequest() } catch { /* 本地退出仍然生效 */ }
    authStorage.clear()
    setUsername('')
  }, [])

  return <AuthContext.Provider value={{ loading, authenticated: Boolean(username && authStorage.token()), username, login, register, logout }}>
    {children}
  </AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return context
}
