import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/FormField'
import { fullDate } from '@/lib/format'
import { useHealth } from '@/hooks/useHealthData'
import { toast } from 'sonner'

export function MorningDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { sleepDays, upsertSleep } = useHealth()
  const recent = sleepDays.slice(0, 14)
  const [date, setDate] = useState(() => recent[0]?.date ?? '')
  const [time, setTime] = useState(() => recent[0]?.wakeTime?.slice(11, 16) ?? '')
  const [energy, setEnergy] = useState<number | null>(() => recent[0]?.energy ?? null)
  const selected = sleepDays.find((record) => record.date === date)

  function changeDate(nextDate: string) {
    const next = sleepDays.find((record) => record.date === nextDate)
    setDate(nextDate)
    setTime(next?.wakeTime?.slice(11, 16) ?? '')
    setEnergy(next?.energy ?? null)
  }
  function save() {
    if (!selected) return
    const wakeDate = selected.wakeTime?.slice(0, 10) ?? selected.date
    upsertSleep({
      ...selected,
      wakeTime: time ? `${wakeDate}T${time}:00` : null,
      energy,
      origin: selected.origin === 'device' ? 'edited' : selected.origin,
      updatedAt: new Date().toISOString(),
    })
    toast.success('晨间记录已保存，睡眠图表已更新')
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>记录今晨</DialogTitle><DialogDescription>核对设备记录的醒来时间，并记录醒来后的精神感受。1 分很差，5 分很好。</DialogDescription></DialogHeader>
        <div className="space-y-5">
          <FormField label="对应睡眠日期"><select className="field-input" value={date} onChange={(event) => changeDate(event.target.value)}>{recent.map((record) => <option key={record.id} value={record.date}>{fullDate(record.date)}</option>)}</select></FormField>
          <FormField label="醒来时间"><input className="field-input" type="time" value={time} onChange={(event) => setTime(event.target.value)} /></FormField>
          <div><span className="mb-2 block text-sm font-medium">早晨精神</span><div className="grid grid-cols-5 gap-2" role="group" aria-label="早晨精神评分">{[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" className={`energy-button ${energy === value ? 'active' : ''}`} aria-pressed={energy === value} onClick={() => setEnergy(value)}>{value}</button>)}</div></div>
        </div>
        <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>取消</Button><Button type="button" onClick={save} disabled={!selected}>保存晨间记录</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
