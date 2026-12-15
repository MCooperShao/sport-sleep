import { useEffect, useRef, useState } from 'react'
import { FileImage, ImagePlus, LoaderCircle, ScanText, ShieldCheck } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { recognizeScreenshot, type OcrResult, type ScreenshotKind } from '@/lib/ocr'
import { formatDuration, formatMinutes, timePart } from '@/lib/format'

interface ScreenshotImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  kind: ScreenshotKind
  onResult: (result: OcrResult) => void
}

const MAX_FILE_SIZE = 15 * 1024 * 1024

export function ScreenshotImportDialog({ open, onOpenChange, kind, onResult }: ScreenshotImportDialogProps) {
  const [files, setFiles] = useState<File[]>([])
  const [previewUrls, setPreviewUrls] = useState<string[]>([])
  const previewRef = useRef<string[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<OcrResult | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const isRun = kind === 'run'

  useEffect(() => () => {
    previewRef.current.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  function chooseFiles(selected: FileList | undefined) {
    if (!selected || selected.length === 0 || busy) return
    const next = Array.from(selected).slice(0, isRun ? 1 : 2)
    if (selected.length > next.length) {
      setError(isRun ? '跑步截图一次请选择 1 张。' : '睡眠截图一次最多选择 2 张。')
      return
    }
    if (next.some((item) => !['image/jpeg', 'image/png'].includes(item.type))) {
      setError('请选择 JPG 或 PNG 截图。')
      return
    }
    if (next.some((item) => item.size > MAX_FILE_SIZE)) {
      setError('每张截图不能超过 15 MB，请压缩后再试。')
      return
    }
    previewRef.current.forEach((url) => URL.revokeObjectURL(url))
    const urls = next.map((item) => URL.createObjectURL(item))
    previewRef.current = urls
    setFiles(next)
    setPreviewUrls(urls)
    setResult(null)
    setError('')
    setProgress(0)
    setProgressText('')
  }

  async function recognize() {
    if (files.length === 0 || busy) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const next = await recognizeScreenshot(isRun ? files[0] : files, kind, (value, status) => {
        setProgress(Math.round(value))
        setProgressText(status)
      })
      setResult(next)
    } catch {
      setError('本地识别未能完成。请确认截图清晰、版式与示例一致，然后重试；也可以取消后手动新增。')
      setProgress(0)
      setProgressText('')
    } finally {
      setBusy(false)
    }
  }

  function confirmDraft() {
    if (!result) return
    onResult(result)
    onOpenChange(false)
  }

  const draft = result?.draft
  const runDraft = draft && 'distanceKm' in draft ? draft : null
  const sleepDraft = draft && 'durationMin' in draft ? draft : null

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next) }}>
      <DialogContent
        className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl"
        showCloseButton={!busy}
        onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }}
        onPointerDownOutside={(event) => { if (busy) event.preventDefault() }}
      >
        <DialogHeader>
          <DialogTitle>导入{isRun ? '跑步' : '睡眠'}截图</DialogTitle>
          <DialogDescription>{isRun ? '选择 1 张小米跑步详情截图。' : '选择 1～2 张同一天的睡眠截图，概览与详情会自动合并，顺序不限。'}图片仅在当前浏览器本地处理，识别结果必须核对后才会保存。</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="space-y-3">
            <input
              ref={inputRef}
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,.jpg,.jpeg,.png"
              disabled={busy}
              multiple={!isRun}
              onChange={(event) => chooseFiles(event.target.files ?? undefined)}
            />
            {previewUrls.length > 0 ? (
              <div className="space-y-2">
                <div className={`grid gap-2 ${previewUrls.length > 1 ? 'grid-cols-2' : ''}`}>
                  {previewUrls.map((url, index) => (
                    <div key={url} className="overflow-hidden rounded-xl border bg-muted/40 p-2">
                      <img className="mx-auto max-h-64 w-auto max-w-full rounded-lg object-contain" src={url} alt={`待识别的健康截图 ${index + 1}`} />
                      <p className="mt-1 text-center text-xs text-muted-foreground">截图 {index + 1}</p>
                    </div>
                  ))}
                </div>
                {!isRun && files.length === 1 && <p className="text-xs leading-5 text-muted-foreground">可重新一次选择两张，补齐各阶段时长；单图缺失的字段会留空。</p>}
              </div>
            ) : (
              <button
                type="button"
                className="flex min-h-64 w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-5 text-center transition-colors hover:border-primary hover:bg-accent focus-visible:border-primary"
                onClick={() => inputRef.current?.click()}
              >
                <ImagePlus className="h-8 w-8 text-primary" />
                <span className="font-medium">选择{isRun ? '跑步' : '睡眠'}详情截图</span>
                <span className="text-xs leading-5 text-muted-foreground">{isRun ? '选择 1 张' : '可一次选择 1～2 张，顺序不限'}，每张最大 15 MB<br />请尽量保留完整页面，不要裁掉日期</span>
              </button>
            )}
            {files.length > 0 && (
              <div className="space-y-1 text-xs text-muted-foreground">
                {files.map((item, index) => (
                  <div key={`${item.name}-${item.lastModified}`} className="flex min-w-0 items-center gap-2"><FileImage className="h-4 w-4 shrink-0" /><span className="truncate">{index + 1}. {item.name}</span></div>
                ))}
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>重新选择</Button>
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-4">
            <div className="rounded-xl border bg-accent/60 p-4 text-sm leading-6">
              <div className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-primary" />本地识别，手动确认</div>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">首次使用会按需加载本地中文与数字模型。空白字段可在下一步补充，识别错误可直接修改。</p>
            </div>

            {busy && (
              <div className="space-y-2" aria-live="polite">
                <div className="flex items-center justify-between gap-3 text-sm"><span>{progressText || '正在准备本地识别'}</span><span className="tabular-nums">{progress}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="截图识别进度">
                  <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${progress}%` }} />
                </div>
                <p className="text-xs text-muted-foreground">识别期间请保持此窗口打开，通常只需数秒。</p>
              </div>
            )}

            {error && <p className="form-error" role="alert">{error}</p>}

            {result && draft && (
              <div className="space-y-4" aria-live="polite">
                <div>
                  <h3 className="text-sm font-semibold">识别摘要</h3>
                  <p className="mt-1 text-xs text-muted-foreground">以下只是草稿，下一步可修改所有字段。</p>
                </div>
                {isRun && runDraft ? (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border p-4 text-sm">
                    <div><dt className="text-xs text-muted-foreground">日期</dt><dd>{runDraft.date || '—'}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">开始时间</dt><dd>{timePart(runDraft.startTime)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">距离</dt><dd>{runDraft.distanceKm ? `${runDraft.distanceKm} 公里` : '—'}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">用时</dt><dd>{runDraft.durationSec ? formatDuration(runDraft.durationSec) : '—'}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">平均心率</dt><dd>{runDraft.avgHr === null ? '—' : `${runDraft.avgHr} 次／分`}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">步数</dt><dd>{runDraft.steps ?? '—'}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">平均配速</dt><dd>{runDraft.avgPaceSecKm === null ? '—' : `${Math.floor(runDraft.avgPaceSecKm / 60)}′${String(runDraft.avgPaceSecKm % 60).padStart(2, '0')}″`}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">步频／步幅</dt><dd>可在下一步补充或估算</dd></div>
                  </dl>
                ) : sleepDraft ? (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border p-4 text-sm">
                    <div><dt className="text-xs text-muted-foreground">记录日期</dt><dd>{sleepDraft.date || '—'}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">设备总睡眠</dt><dd>{formatMinutes(sleepDraft.durationMin)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">入睡时间</dt><dd>{timePart(sleepDraft.bedtime)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">醒来时间</dt><dd>{timePart(sleepDraft.wakeTime)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">睡眠评分</dt><dd>{sleepDraft.score ?? '截图未提供'}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">清醒</dt><dd>{sleepDraft.awakeCount === null && sleepDraft.awakeMin === null ? '—' : `${sleepDraft.awakeCount ?? '—'} 次／${formatMinutes(sleepDraft.awakeMin)}`}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">深睡</dt><dd>{formatMinutes(sleepDraft.deepMin)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">浅睡</dt><dd>{formatMinutes(sleepDraft.lightMin)}{sleepDraft.flags.includes('浅睡时长按总睡眠核算') && <span className="ml-1 text-xs text-muted-foreground">（核算）</span>}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">快速眼动</dt><dd>{formatMinutes(sleepDraft.remMin)}</dd></div>
                  </dl>
                ) : null}
                <details className="rounded-lg border px-3 py-2 text-xs">
                  <summary className="cursor-pointer font-medium">查看原始识别文字</summary>
                  <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-words text-muted-foreground">{result.rawText || '未识别到整图文字'}</pre>
                  <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words text-muted-foreground">{Object.entries(result.numericText).map(([key, value]) => `${key}: ${value}`).join('\n')}</pre>
                </details>
              </div>
            )}

            {!result && !busy && !error && (
              <div className="empty-state min-h-40">选择截图后开始识别。<br />日期和关键数字会分别核对。</div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <p className="text-left text-xs text-muted-foreground">跑步单图导入；睡眠支持两张截图合并</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>取消</Button>
            {result ? (
              <>
                <Button type="button" variant="outline" disabled={busy} onClick={recognize}><ScanText className="h-4 w-4" />重新识别</Button>
                <Button type="button" onClick={confirmDraft}>核对并编辑</Button>
              </>
            ) : (
              <Button type="button" disabled={files.length === 0 || busy} onClick={recognize}>
                {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ScanText className="h-4 w-4" />}
                {busy ? '正在本地识别' : '开始本地识别'}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
