import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Activity, Cloud, Eye, EyeOff, LoaderCircle, LockKeyhole, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { captchaRequest, type CaptchaResponse } from '@/lib/api'
import { Button } from '@/components/ui/button'

type AuthMode = 'login' | 'register'

export function LoginPage() {
  const { login, register } = useAuth()
  const [mode, setMode] = useState<AuthMode>('login')
  const [username, setUsername] = useState('cooper')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [captcha, setCaptcha] = useState<CaptchaResponse | null>(null)
  const [captchaCode, setCaptchaCode] = useState('')
  const [captchaLoading, setCaptchaLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const registering = mode === 'register'

  const refreshCaptcha = useCallback(async () => {
    setCaptchaLoading(true)
    setCaptcha(null)
    setCaptchaCode('')
    try {
      setCaptcha(await captchaRequest())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '验证码加载失败，请点击图片重试')
    } finally {
      setCaptchaLoading(false)
    }
  }, [])

  useEffect(() => {
    if (registering) void refreshCaptcha()
  }, [registering, refreshCaptcha])

  function switchMode(next: AuthMode) {
    if (next === mode) return
    setMode(next)
    setError('')
    setPassword('')
    setConfirmPassword('')
    setShowPassword(false)
    setUsername(next === 'login' ? 'cooper' : '')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!username.trim() || !password) return setError('请输入用户名和密码。')
    if (registering) {
      if (!email.trim()) return setError('请输入邮箱。')
      if (password.length < 8 || password.length > 72) return setError('密码长度必须为 8～72 位。')
      if (password !== confirmPassword) return setError('两次输入的密码不一致。')
      if (!captcha || captchaCode.trim().length !== 4) return setError('请输入 4 位图形验证码。')
    }
    setBusy(true)
    setError('')
    try {
      if (registering) {
        await register({ username, email, password, captchaId: captcha!.id, captchaCode: captchaCode.trim() })
      } else {
        await login(username, password)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `${registering ? '注册' : '登录'}失败，请稍后重试`)
      if (registering) void refreshCaptcha()
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-3">
          <span className="brand-mark h-11 w-11"><Activity className="h-5 w-5" /></span>
          <div><h1 className="text-2xl font-semibold tracking-tight">节律</h1><p className="text-sm text-muted-foreground">个人健康日志 · 云端同步</p></div>
        </div>
        <section className="panel p-6 sm:p-8">
          <div className="mb-6 grid grid-cols-2 rounded-lg bg-muted p-1" aria-label="登录或注册">
            <button type="button" className={`min-h-9 rounded-md text-sm font-medium transition-colors ${!registering ? 'bg-card shadow-xs' : 'text-muted-foreground hover:text-foreground'}`} onClick={() => switchMode('login')} disabled={busy}>登录</button>
            <button type="button" className={`min-h-9 rounded-md text-sm font-medium transition-colors ${registering ? 'bg-card shadow-xs' : 'text-muted-foreground hover:text-foreground'}`} onClick={() => switchMode('register')} disabled={busy}>注册</button>
          </div>
          <div className="mb-6">
            <h2 className="text-lg font-semibold">{registering ? '创建你的健康空间' : '登录你的健康空间'}</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{registering ? '每个账号拥有独立的跑步、睡眠和作息数据，注册后自动登录。' : '登录后，手机与电脑会同步确认保存的跑步和睡眠记录。'}</p>
          </div>
          <form className="space-y-4" onSubmit={submit}>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">用户名</span>
              <input className="field-input" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} disabled={busy} minLength={registering ? 3 : undefined} maxLength={registering ? 32 : 64} placeholder={registering ? '3～32 位，支持中文、字母和数字' : ''} required />
            </label>
            {registering && (
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">邮箱</span>
                <input className="field-input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} maxLength={254} placeholder="name@example.com" required />
                <span className="mt-1 block text-xs leading-5 text-muted-foreground">仅校验格式和唯一性，当前不会发送验证邮件。</span>
              </label>
            )}
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">密码</span>
              <span className="relative block">
                <input className="field-input pr-12" type={showPassword ? 'text' : 'password'} autoComplete={registering ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} minLength={registering ? 8 : undefined} maxLength={registering ? 72 : undefined} placeholder={registering ? '8～72 位' : ''} required />
                <Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? '隐藏密码' : '显示密码'}>{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button>
              </span>
            </label>
            {registering && (
              <>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium">确认密码</span>
                  <input className="field-input" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} disabled={busy} minLength={8} maxLength={72} required />
                </label>
                <div>
                  <span className="mb-1.5 block text-sm font-medium">图形验证码</span>
                  <div className="flex gap-3">
                    <input className="field-input min-w-0 flex-1 uppercase" autoComplete="off" inputMode="text" value={captchaCode} onChange={(event) => setCaptchaCode(event.target.value.replace(/\s/g, '').slice(0, 4))} disabled={busy || captchaLoading} maxLength={4} placeholder="输入图中 4 位字符" required />
                    <button type="button" className="relative flex h-11 w-[132px] shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted transition-colors hover:border-ring disabled:opacity-60" onClick={() => void refreshCaptcha()} disabled={busy || captchaLoading} aria-label="刷新图形验证码" title="看不清？点击刷新">
                      {captcha && !captchaLoading ? <img className="h-full w-full object-cover" src={captcha.image} alt="图形验证码，点击图片刷新" /> : <LoaderCircle className="h-5 w-5 animate-spin text-muted-foreground" />}
                    </button>
                  </div>
                  <button type="button" className="mt-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => void refreshCaptcha()} disabled={busy || captchaLoading}><RefreshCw className="h-3 w-3" />看不清，换一张（5 分钟内有效）</button>
                </div>
              </>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <Button className="w-full" type="submit" disabled={busy || (registering && captchaLoading)}>
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : registering ? <UserPlus className="h-4 w-4" /> : <LockKeyhole className="h-4 w-4" />}
              {busy ? `正在${registering ? '注册' : '登录'}` : registering ? '注册并进入' : '登录并同步'}
            </Button>
          </form>
          <p className="mt-5 text-center text-sm text-muted-foreground">
            {registering ? '已有账号？' : '还没有账号？'}
            <button type="button" className="ml-1 font-medium text-primary hover:underline" onClick={() => switchMode(registering ? 'login' : 'register')} disabled={busy}>{registering ? '返回登录' : '立即注册'}</button>
          </p>
        </section>
        <div className="mt-5 grid gap-2 text-xs leading-5 text-muted-foreground sm:grid-cols-2">
          <p className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />截图 OCR 仍在当前设备完成</p>
          <p className="flex items-start gap-2"><Cloud className="mt-0.5 h-4 w-4 shrink-0 text-primary" />原始截图默认不上传服务器</p>
        </div>
      </div>
    </main>
  )
}
