import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/FormField'
import { todayLocal } from '@/lib/format'
import type { RunRecord } from '@/types/health'

interface RunDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  record: RunRecord | null
  draft?: RunRecord | null
  onSave: (record: RunRecord) => void
  onDelete: (record: RunRecord) => void
}

const blank = () => ({ date: todayLocal(), time: '07:00', distance: '', minutes: '', steps: '', hr: '', cadence: '', stride: '', note: '' })

export function RunDialog({ open, onOpenChange, record, draft, onSave, onDelete }: RunDialogProps) {
  const [form, setForm] = useState(() => {
    const initial = record ?? draft
    return initial ? {
      date: initial.date,
      time: initial.startTime.slice(11, 16),
      distance: initial.distanceKm > 0 ? String(initial.distanceKm) : '',
      minutes: initial.durationSec > 0 ? String(Number((initial.durationSec / 60).toFixed(2))) : '',
      steps: initial.steps?.toString() ?? '',
      hr: initial.avgHr?.toString() ?? '',
      cadence: initial.cadenceEstimated ? '' : initial.avgCadence?.toString() ?? '',
      stride: initial.strideEstimated ? '' : initial.avgStrideM?.toString() ?? '',
      note: initial.note,
    } : blank()
  })
  const [error, setError] = useState('')

  const update = (key: keyof ReturnType<typeof blank>, value: string) => setForm((current) => ({ ...current, [key]: value }))

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const distanceKm = Number(form.distance)
    const durationSec = Math.round(Number(form.minutes) * 60)
    if (!form.date || !form.time || !(distanceKm > 0) || !(durationSec > 0)) {
      setError('请填写日期、开始时间，以及大于 0 的距离和用时。')
      return
    }
    const optional = (value: string) => value.trim() ? Number(value) : null
    const steps = optional(form.steps)
    const avgHr = optional(form.hr)
    const enteredCadence = optional(form.cadence)
    const enteredStride = optional(form.stride)
    if (avgHr !== null && (avgHr < 30 || avgHr > 230)) return setError('平均心率应在 30～230 次／分之间，不确定时请留空。')
    if (enteredCadence !== null && (enteredCadence < 60 || enteredCadence > 240)) return setError('平均步频应在 60～240 步／分之间，不确定时请留空。')
    if (enteredStride !== null && (enteredStride < 0.2 || enteredStride > 3)) return setError('平均步幅应在 0.2～3 米之间，不确定时请留空。')
    if (steps !== null && steps <= 0) return setError('步数应大于 0，不确定时请留空。')
    const derivedCadence = steps && durationSec > 0 ? steps * 60 / durationSec : null
    const derivedStride = steps && steps > 0 ? distanceKm * 1000 / steps : null
    const avgCadence = enteredCadence ?? (derivedCadence && derivedCadence >= 60 && derivedCadence <= 240 ? derivedCadence : null)
    const avgStrideM = enteredStride ?? (derivedStride && derivedStride >= 0.2 && derivedStride <= 3 ? derivedStride : null)
    const now = new Date().toISOString()
    const next: RunRecord = {
      id: record?.id ?? `run_manual_${Date.now()}`,
      date: form.date,
      startTime: `${form.date}T${form.time}:00`,
      endTime: record?.endTime ?? draft?.endTime ?? null,
      distanceKm: Number(distanceKm.toFixed(3)),
      durationSec,
      steps: steps === null ? null : Math.round(steps),
      avgHr: avgHr === null ? null : Math.round(avgHr),
      avgCadence: avgCadence === null ? null : Number(avgCadence.toFixed(1)),
      cadenceEstimated: enteredCadence === null && avgCadence !== null,
      avgStrideM: avgStrideM === null ? null : Number(avgStrideM.toFixed(2)),
      strideEstimated: enteredStride === null && avgStrideM !== null,
      avgPaceSecKm: Math.round(durationSec / distanceKm),
      source: record?.source ?? draft?.source ?? '手动新增',
      origin: record ? (record.origin === 'device' ? 'edited' : record.origin) : draft?.origin ?? 'manual',
      flags: avgHr === null ? ['平均心率缺失'] : [],
      note: form.note.trim(),
      updatedAt: now,
    }
    onSave(next)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{record ? '编辑跑步记录' : draft ? '确认跑步截图识别' : '新增跑步记录'}</DialogTitle>
          <DialogDescription>{draft && !record ? '请逐项核对识别内容，可修改错误并补充步频、备注等；点击保存后才会写入记录。' : '距离和用时必填；留空步频或步幅时，会在步数充足的情况下自动估算并标记。'}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="日期"><input className="field-input" type="date" value={form.date} onChange={(e) => update('date', e.target.value)} required /></FormField>
            <FormField label="开始时间"><input className="field-input" type="time" value={form.time} onChange={(e) => update('time', e.target.value)} required /></FormField>
            <FormField label="距离（公里）"><input className="field-input" type="number" min="0.001" step="0.001" value={form.distance} onChange={(e) => update('distance', e.target.value)} placeholder="例如 5.2" required /></FormField>
            <FormField label="用时（分钟）" hint="可输入小数，例如 30.5"><input className="field-input" type="number" min="0.01" step="0.01" value={form.minutes} onChange={(e) => update('minutes', e.target.value)} placeholder="例如 30.5" required /></FormField>
            <FormField label="步数"><input className="field-input" type="number" min="1" step="1" value={form.steps} onChange={(e) => update('steps', e.target.value)} placeholder="可选" /></FormField>
            <FormField label="平均心率（次／分）"><input className="field-input" type="number" min="30" max="230" value={form.hr} onChange={(e) => update('hr', e.target.value)} placeholder="可选" /></FormField>
            <FormField label="平均步频（步／分）"><input className="field-input" type="number" min="60" max="240" step="0.1" value={form.cadence} onChange={(e) => update('cadence', e.target.value)} placeholder="留空可估算" /></FormField>
            <FormField label="平均步幅（米）"><input className="field-input" type="number" min="0.2" max="3" step="0.01" value={form.stride} onChange={(e) => update('stride', e.target.value)} placeholder="留空可估算" /></FormField>
            <FormField label="备注" full><textarea className="field-input min-h-20 resize-y" value={form.note} onChange={(e) => update('note', e.target.value)} placeholder="例如体感、路线或需要核对的情况" /></FormField>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <DialogFooter className="gap-2 sm:justify-between">
            <div>{record && <Button type="button" variant="outline" className="text-destructive" onClick={() => { onOpenChange(false); onDelete(record) }}>删除记录</Button>}</div>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>取消</Button><Button type="submit">保存并更新图表</Button></div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
