import { useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Database, Files, FolderUp, LoaderCircle, ShieldCheck } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { parseMiFitnessFiles, type MiFitnessImportResult, type MiFitnessProgress } from '@/lib/mifitness'

interface FolderImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImport: (result: MiFitnessImportResult, mode: 'merge' | 'replace') => Promise<void>
}

export function FolderImportDialog({ open, onOpenChange, onImport }: FolderImportDialogProps) {
  const folderInput = useRef<HTMLInputElement>(null)
  const filesInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState<MiFitnessProgress>({ percent: 0, label: '等待选择文件', rowsScanned: 0 })
  const [selectedCount, setSelectedCount] = useState(0)
  const [result, setResult] = useState<MiFitnessImportResult | null>(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')

  async function start(files: FileList | null) {
    if (!files?.length || busy || saving) return
    setSelectedCount(files.length)
    setResult(null)
    setError('')
    setBusy(true)
    setProgress({ percent: 0, label: '正在定位核心 CSV', rowsScanned: 0 })
    try {
      const parsed = await parseMiFitnessFiles(files, setProgress)
      setResult(parsed)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '文件解析失败，请检查导出文件是否完整。')
    } finally {
      setBusy(false)
      if (folderInput.current) folderInput.current.value = ''
      if (filesInput.current) filesInput.current.value = ''
    }
  }

  async function confirmImport() {
    if (!result || saving) return
    setSaving(true)
    setError('')
    try {
      await onImport(result, mode)
      onOpenChange(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '入库失败，现有记录仍保留。')
    } finally {
      setSaving(false)
    }
  }

  const sleepDays = result?.data.sleepDays ?? []
  const stageDays = sleepDays.filter((day) => [day.deepMin, day.lightMin, day.remMin, day.awakeMin].some((value) => value !== null)).length
  const timelineDays = sleepDays.filter((day) => day.sleepSegments?.some((segment) => segment.stages.length)).length
  const locked = busy || saving

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!locked) onOpenChange(next) }}>
      <DialogContent
        className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl"
        showCloseButton={!locked}
        onEscapeKeyDown={(event) => { if (locked) event.preventDefault() }}
        onPointerDownOutside={(event) => { if (locked) event.preventDefault() }}
      >
        <DialogHeader>
          <DialogTitle>导入小米运动健康导出文件</DialogTitle>
          <DialogDescription>选择完整导出文件夹，自动识别其中的跑步、每日睡眠与睡眠阶段。文件在当前设备解析，只有整理后的记录会写入你的数据库。</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <input
            ref={(node) => { folderInput.current = node; node?.setAttribute('webkitdirectory', ''); node?.setAttribute('directory', '') }}
            className="sr-only"
            type="file"
            disabled={locked}
            onChange={(event) => void start(event.target.files)}
          />
          <input ref={filesInput} className="sr-only" type="file" accept=".csv,text/csv" multiple disabled={locked} onChange={(event) => void start(event.target.files)} />
          <button type="button" disabled={locked} onClick={() => folderInput.current?.click()} className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 text-center transition-colors hover:border-primary hover:bg-accent disabled:opacity-60">
            <FolderUp className="h-7 w-7 text-primary" />
            <span className="font-medium">选择整个导出文件夹</span>
            <span className="text-xs text-muted-foreground">自动忽略无关文件，适合电脑</span>
          </button>
          <button type="button" disabled={locked} onClick={() => filesInput.current?.click()} className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 text-center transition-colors hover:border-primary hover:bg-accent disabled:opacity-60">
            <Files className="h-7 w-7 text-primary" />
            <span className="font-medium">选择三份核心 CSV</span>
            <span className="text-xs text-muted-foreground">适合手机或不便选择文件夹时</span>
          </button>
        </div>

        {selectedCount > 0 && <p className="text-xs text-muted-foreground">本次选择了 {selectedCount} 个文件；仅扫描三份核心 CSV。</p>}

        {(busy || saving) && (
          <div className="space-y-3 rounded-xl border bg-accent/50 p-4" aria-live="polite">
            <div className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2"><LoaderCircle className="h-4 w-4 animate-spin text-primary" />{saving ? '正在写入服务器并同步' : progress.label}</span><span className="tabular-nums">{saving ? '请稍候' : `${progress.percent}%`}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="文件解析进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={saving ? 100 : progress.percent}>
              <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${saving ? 100 : progress.percent}%` }} />
            </div>
            <p className="text-xs leading-5 text-muted-foreground">已扫描 {progress.rowsScanned.toLocaleString('zh-CN')} 行。大文件会分块读取，请保持此窗口打开。</p>
          </div>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}

        {result && !busy && (
          <div className="space-y-5" aria-live="polite">
            <div className="flex items-start gap-3 rounded-xl border bg-accent/50 p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0"><h3 className="font-medium">解析完成，可以预览入库内容</h3><p className="mt-1 break-all text-xs leading-5 text-muted-foreground">{result.accountId ? `检测到导出 UID：${result.accountId}。` : '未识别到单一 UID，请核对文件来源。'}共扫描 {result.rowsScanned.toLocaleString('zh-CN')} 行。</p></div>
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border p-4"><dt className="text-xs text-muted-foreground">跑步</dt><dd className="mt-1 text-xl font-semibold">{result.data.runs.length}<span className="ml-1 text-xs font-normal">次</span></dd></div>
              <div className="rounded-xl border p-4"><dt className="text-xs text-muted-foreground">睡眠</dt><dd className="mt-1 text-xl font-semibold">{sleepDays.length}<span className="ml-1 text-xs font-normal">天</span></dd></div>
              <div className="rounded-xl border p-4"><dt className="text-xs text-muted-foreground">阶段时长</dt><dd className="mt-1 text-xl font-semibold">{stageDays}<span className="ml-1 text-xs font-normal">天</span></dd></div>
              <div className="rounded-xl border p-4"><dt className="text-xs text-muted-foreground">夜间时间轴</dt><dd className="mt-1 text-xl font-semibold">{timelineDays}<span className="ml-1 text-xs font-normal">天</span></dd></div>
            </dl>
            {result.warnings.length > 0 && <div className="rounded-xl border border-amber-600/30 bg-amber-500/10 p-4 text-sm"><div className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" />解析提示</div><ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-muted-foreground">{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>}

            <fieldset className="space-y-3">
              <legend className="text-sm font-medium">选择入库方式</legend>
              <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${mode === 'merge' ? 'border-primary bg-accent/50' : 'hover:bg-muted'}`}>
                <input className="mt-1 h-4 w-4 accent-primary" type="radio" name="folder-import-mode" checked={mode === 'merge'} onChange={() => setMode('merge')} />
                <span><span className="block text-sm font-medium">合并更新（推荐）</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">新增缺失日期、补充睡眠阶段，保留手动新增和已修改记录；其他设备会自动收到更新。</span></span>
              </label>
              <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${mode === 'replace' ? 'border-destructive bg-destructive/5' : 'hover:bg-muted'}`}>
                <input className="mt-1 h-4 w-4 accent-primary" type="radio" name="folder-import-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                <span><span className="block text-sm font-medium">替换当前账户全部记录</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">删除云端不在本次导出中的记录，也会舍弃手动修改。仅用于明确换用另一份完整账户数据。</span></span>
              </label>
            </fieldset>
            <div className="flex gap-2 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><p>阶段状态按小米原始编码整理为浅睡、深睡、快速眼动和清醒；它们用于个人趋势观察，不作为医学诊断。</p></div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <p className="flex items-center gap-2 text-left text-xs text-muted-foreground"><Database className="h-4 w-4" />解析预览不会改动数据库</p>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={locked} onClick={() => onOpenChange(false)}>取消</Button><Button type="button" disabled={!result || locked} variant={mode === 'replace' ? 'destructive' : 'default'} onClick={() => void confirmImport()}>{saving ? '正在入库' : mode === 'replace' ? '确认替换并入库' : '确认合并并入库'}</Button></div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
