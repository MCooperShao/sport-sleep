import { useState } from 'react'
import { Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { usePreferences } from '@/hooks/usePreferences'
import { validSleepPreferences, type SleepPreferences } from '@/lib/sleepPreferences'

interface SleepPreferencesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SleepPreferencesDialog({ open, onOpenChange }: SleepPreferencesDialogProps) {
  const { preferences, saving, savePreferences } = usePreferences()
  const [draft, setDraft] = useState<SleepPreferences>(preferences.sleep)
  const valid = validSleepPreferences(draft)

  async function save() {
    if (!valid) return
    try {
      await savePreferences({ ...preferences, sleep: draft })
      toast.success('作息标准已保存，统计、趋势和建议已重新计算')
      onOpenChange(false)
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : '作息设置保存失败')
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next) }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Settings2 className="h-5 w-5 text-primary" />个人作息标准</DialogTitle>
          <DialogDescription>按你的习惯划分入睡时间。更改只影响分类和统计，不会改写原始睡眠记录；保存后会同步到手机和电脑。</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1" role="radiogroup" aria-label="作息划分方式">
          <button type="button" role="radio" aria-checked={draft.mode === 'single'} className={`min-h-11 rounded-lg px-3 text-sm font-medium transition-colors ${draft.mode === 'single' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`} onClick={() => setDraft({ ...draft, mode: 'single' })}>单一晚睡线</button>
          <button type="button" role="radio" aria-checked={draft.mode === 'ranges'} className={`min-h-11 rounded-lg px-3 text-sm font-medium transition-colors ${draft.mode === 'ranges' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`} onClick={() => setDraft({ ...draft, mode: 'ranges' })}>多档作息分区</button>
        </div>

        <div className="space-y-4 rounded-xl border p-4">
          <div className="grid gap-4 sm:grid-cols-3">
            {draft.mode === 'ranges' && <label className="space-y-2 text-sm font-medium">早睡不晚于<input className="field-input min-h-11 w-full" type="time" value={draft.earlyBefore} onChange={(event) => setDraft({ ...draft, earlyBefore: event.target.value })} /></label>}
            <label className={`space-y-2 text-sm font-medium ${draft.mode === 'single' ? 'sm:col-span-3' : ''}`}>晚于此时算晚睡<input className="field-input min-h-11 w-full" type="time" value={draft.lateAfter} onChange={(event) => setDraft({ ...draft, lateAfter: event.target.value })} /></label>
            {draft.mode === 'ranges' && <label className="space-y-2 text-sm font-medium">晚于此时算极晚<input className="field-input min-h-11 w-full" type="time" value={draft.veryLateAfter} onChange={(event) => setDraft({ ...draft, veryLateAfter: event.target.value })} /></label>}
          </div>
          {!valid && <p className="text-sm text-destructive" role="alert">三个边界需要按“傍晚 → 午夜 → 次日凌晨”的先后顺序排列，且不能相同。</p>}
          {valid && (draft.mode === 'single' ? (
            <div className="rounded-lg bg-muted px-4 py-3 text-sm leading-6"><p><b>{draft.lateAfter}</b> 及以前：正常时段</p><p>晚于 <b>{draft.lateAfter}</b>：晚睡</p></div>
          ) : (
            <div className="rounded-lg bg-muted px-4 py-3 text-sm leading-6"><p>早睡：不晚于 <b>{draft.earlyBefore}</b></p><p>合理时段：晚于 {draft.earlyBefore}，不晚于 <b>{draft.lateAfter}</b></p><p>晚睡：晚于 {draft.lateAfter}，不晚于 <b>{draft.veryLateAfter}</b></p><p>极晚入睡：晚于 <b>{draft.veryLateAfter}</b></p></div>
          ))}
          <p className="text-xs leading-5 text-muted-foreground">跨午夜会按连续夜间处理。例如晚睡线 23:30、极晚线 01:30，则 00:20 属于晚睡。白天小睡不参与晚睡统计。</p>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>取消</Button>
          <Button type="button" disabled={!valid || saving} onClick={() => void save()}>{saving ? '正在保存…' : '保存并重算'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
