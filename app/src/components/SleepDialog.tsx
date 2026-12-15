import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/FormField'
import { todayLocal } from '@/lib/format'
import { usePreferences } from '@/hooks/usePreferences'
import { isLateCategory, sleepScheduleCategory } from '@/lib/sleepPreferences'
import type { SleepRecord } from '@/types/health'

interface SleepDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  record: SleepRecord | null
  draft?: SleepRecord | null
  existingDates: string[]
  onSave: (record: SleepRecord) => void
  onDelete: (record: SleepRecord) => void
}

const blank = () => ({ date: todayLocal(), bedtime: '', wake: '', duration: '', deep: '', light: '', rem: '', awakeMin: '', deepCount: '', lightCount: '', remCount: '', awakeCount: '', score: '', energy: '', note: '' })
const localInput = (value: string | null) => value ? value.slice(0, 16) : ''
const optional = (value: string) => value.trim() ? Number(value) : null

export function SleepDialog({ open, onOpenChange, record, draft, existingDates, onSave, onDelete }: SleepDialogProps) {
  const { preferences } = usePreferences()
  const [form, setForm] = useState(() => {
    const initial = record ?? draft
    return initial ? {
      date: initial.date, bedtime: localInput(initial.bedtime), wake: localInput(initial.wakeTime),
      duration: initial.durationMin ? initial.durationMin.toString() : '', deep: initial.deepMin?.toString() ?? '', light: initial.lightMin?.toString() ?? '',
      rem: initial.remMin?.toString() ?? '', awakeMin: initial.awakeMin?.toString() ?? '', awakeCount: initial.awakeCount?.toString() ?? '',
      deepCount: initial.deepCount?.toString() ?? '', lightCount: initial.lightCount?.toString() ?? '', remCount: initial.remCount?.toString() ?? '',
      score: initial.score?.toString() ?? '', energy: initial.energy?.toString() ?? '', note: initial.note,
    } : blank()
  })
  const [error, setError] = useState('')
  const update = (key: keyof ReturnType<typeof blank>, value: string) => setForm((current) => ({ ...current, [key]: value }))

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!form.date) return setError('请填写睡眠日期。')
    if (existingDates.includes(form.date) && form.date !== record?.date) return setError('这一天已有睡眠记录，请直接编辑原记录。')
    let durationMin = optional(form.duration)
    if (durationMin === null && form.bedtime && form.wake) {
      const difference = new Date(form.wake).getTime() - new Date(form.bedtime).getTime()
      if (difference > 0) durationMin = Math.round(difference / 60000)
    }
    if (durationMin === null || durationMin <= 0) return setError('请填写大于 0 的睡眠时长，或填写完整的入睡与醒来时间。')
    const score = optional(form.score)
    if (score !== null && (score < 0 || score > 100)) return setError('睡眠评分应在 0～100 之间。')
    const energy = optional(form.energy)
    if (energy !== null && (energy < 1 || energy > 5)) return setError('晨间精神评分应在 1～5 之间。')
    const bedtime = form.bedtime ? `${form.bedtime}:00` : null
    const wakeTime = form.wake ? `${form.wake}:00` : null
    const category = sleepScheduleCategory({ bedtime, date: form.date }, preferences.sleep)
    const late = category === null ? null : isLateCategory(category)
    const numeric = (value: string) => {
      const parsed = optional(value)
      return parsed === null ? null : Math.round(parsed)
    }
    const next: SleepRecord = {
      id: record?.id ?? `sleep_manual_${Date.now()}`,
      date: form.date,
      bedtime,
      wakeTime,
      durationMin: Math.round(durationMin),
      totalDurationMin: Math.round(durationMin),
      deepMin: numeric(form.deep), lightMin: numeric(form.light), remMin: numeric(form.rem),
      awakeMin: numeric(form.awakeMin), awakeCount: numeric(form.awakeCount), score: numeric(form.score), late,
      deepCount: numeric(form.deepCount), lightCount: numeric(form.lightCount), remCount: numeric(form.remCount),
      segmentCount: record?.segmentCount ?? draft?.segmentCount ?? 1,
      sleepSegments: record?.sleepSegments ?? draft?.sleepSegments ?? [],
      actualOutOfBed: record?.actualOutOfBed ?? draft?.actualOutOfBed ?? null,
      energy: energy === null ? null : Math.round(energy),
      source: record?.source ?? draft?.source ?? '手动新增',
      origin: record ? (record.origin === 'device' ? 'edited' : record.origin) : draft?.origin ?? 'manual',
      flags: (record ?? draft)?.flags.filter((flag) => flag !== '每日汇总无分段明细') ?? [],
      note: form.note.trim(), updatedAt: new Date().toISOString(),
    }
    onSave(next)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{record ? '编辑睡眠记录' : draft ? '确认睡眠截图识别' : '新增睡眠记录'}</DialogTitle><DialogDescription>{draft && !record ? '请核对设备总睡眠、入睡与醒来时间，可补充晨间精神和备注；点击保存后才会写入记录。' : `日期和睡眠时长必填。作息分类按当前个人标准（晚睡线 ${preferences.sleep.lateAfter}）生成；未知数据请留空。`}</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="记录日期" hint="通常填写醒来的日期"><input className="field-input" type="date" value={form.date} onChange={(e) => update('date', e.target.value)} required /></FormField>
            <FormField label="睡眠时长（分钟）" hint="留空时可由起止时间换算"><input className="field-input" type="number" min="1" value={form.duration} onChange={(e) => update('duration', e.target.value)} placeholder="例如 430" /></FormField>
            <FormField label="入睡时间"><input className="field-input" type="datetime-local" value={form.bedtime} onChange={(e) => update('bedtime', e.target.value)} /></FormField>
            <FormField label="醒来时间"><input className="field-input" type="datetime-local" value={form.wake} onChange={(e) => update('wake', e.target.value)} /></FormField>
            <FormField label="早晨精神（1～5）"><select className="field-input" value={form.energy} onChange={(e) => update('energy', e.target.value)}><option value="">未记录</option>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} 分</option>)}</select></FormField>
            <FormField label="睡眠评分"><input className="field-input" type="number" min="0" max="100" value={form.score} onChange={(e) => update('score', e.target.value)} placeholder="可选" /></FormField>
            <FormField label="清醒时长（分钟）"><input className="field-input" type="number" min="0" value={form.awakeMin} onChange={(e) => update('awakeMin', e.target.value)} placeholder="可选" /></FormField>
            <FormField label="深睡（分钟）"><input className="field-input" type="number" min="0" value={form.deep} onChange={(e) => update('deep', e.target.value)} placeholder="可选" /></FormField>
            <FormField label="浅睡（分钟）"><input className="field-input" type="number" min="0" value={form.light} onChange={(e) => update('light', e.target.value)} placeholder="可选" /></FormField>
            <FormField label="快速眼动（分钟）"><input className="field-input" type="number" min="0" value={form.rem} onChange={(e) => update('rem', e.target.value)} placeholder="可选" /></FormField>
            <FormField label="深睡连续分段次数"><input className="field-input" type="number" min="0" value={form.deepCount} onChange={(e) => update('deepCount', e.target.value)} placeholder="未知请留空" /></FormField>
            <FormField label="浅睡连续分段次数"><input className="field-input" type="number" min="0" value={form.lightCount} onChange={(e) => update('lightCount', e.target.value)} placeholder="未知请留空" /></FormField>
            <FormField label="快速眼动连续分段次数"><input className="field-input" type="number" min="0" value={form.remCount} onChange={(e) => update('remCount', e.target.value)} placeholder="未知请留空" /></FormField>
            <FormField label="清醒次数"><input className="field-input" type="number" min="0" value={form.awakeCount} onChange={(e) => update('awakeCount', e.target.value)} placeholder="未知请留空" /></FormField>
            <FormField label="备注" full><textarea className="field-input min-h-20 resize-y" value={form.note} onChange={(e) => update('note', e.target.value)} placeholder="例如夜醒、赖床或主观感受" /></FormField>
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
