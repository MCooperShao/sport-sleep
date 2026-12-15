import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { BedDouble, Clock3, MoonStar, Pencil, Waves } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { FlagBadge } from '@/components/RecordBadge'
import { usePreferences } from '@/hooks/usePreferences'
import { scheduleDescription } from '@/lib/sleepPreferences'
import { formatMinutes, fullDate, timePart } from '@/lib/format'
import type { SleepRecord, SleepStage } from '@/types/health'

interface SleepDetailDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  record: SleepRecord
  onEdit: (record: SleepRecord) => void
}

const STAGES: { key: SleepStage; name: string; minutes: (record: SleepRecord) => number | null; count: (record: SleepRecord) => number | null; color: string }[] = [
  { key: 'deep', name: '深睡', minutes: (record) => record.deepMin, count: (record) => record.deepCount, color: 'var(--sleep-deep)' },
  { key: 'light', name: '浅睡', minutes: (record) => record.lightMin, count: (record) => record.lightCount, color: 'var(--sleep-light)' },
  { key: 'rem', name: '快速眼动', minutes: (record) => record.remMin, count: (record) => record.remCount, color: 'var(--sleep-rem)' },
  { key: 'awake', name: '清醒', minutes: (record) => record.awakeMin, count: (record) => record.awakeCount, color: 'var(--sleep-awake)' },
]

const stageClass: Record<SleepStage, string> = {
  deep: 'bg-[var(--sleep-deep)]',
  light: 'bg-[var(--sleep-light)]',
  rem: 'bg-[var(--sleep-rem)]',
  awake: 'bg-[var(--sleep-awake)]',
}

export function SleepDetailDialog({ open, onOpenChange, record, onEdit }: SleepDetailDialogProps) {
  const { preferences } = usePreferences()
  const stageData = STAGES.map((stage) => ({ ...stage, value: stage.minutes(record) ?? 0 })).filter((stage) => stage.value > 0)
  const stageTotal = stageData.reduce((total, stage) => total + stage.value, 0)
  const mainSegment = record.sleepSegments?.find((segment) => segment.isMain) ?? record.sleepSegments?.[0]
  const stages = mainSegment?.stages ?? []
  const stageSeconds = stages.reduce((total, stage) => total + Math.max(0, new Date(stage.endTime).getTime() - new Date(stage.startTime).getTime()) / 1000, 0)
  const otherSegments = record.sleepSegments?.filter((segment) => segment !== mainSegment) ?? []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{fullDate(record.date)} · 睡眠详情</DialogTitle>
          <DialogDescription>设备阶段用于观察个人睡眠结构；天数较多的阶段次数来自原始连续状态分段，并不等同于医学意义上的觉醒事件。</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl border p-4"><div className="flex items-center gap-2 text-xs text-muted-foreground"><MoonStar className="h-4 w-4" />夜间睡眠</div><p className="mt-2 text-xl font-semibold">{formatMinutes(record.durationMin)}</p><p className="mt-1 text-xs text-muted-foreground">当天总计 {formatMinutes(record.totalDurationMin)}</p></div>
          <div className="rounded-xl border p-4"><div className="flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="h-4 w-4" />入睡／醒来</div><p className="mt-2 text-sm font-semibold">{timePart(record.bedtime)} — {timePart(record.wakeTime)}</p><p className="mt-1 text-xs text-muted-foreground">{scheduleDescription(record, preferences.sleep)}</p></div>
          <div className="rounded-xl border p-4"><div className="flex items-center gap-2 text-xs text-muted-foreground"><BedDouble className="h-4 w-4" />设备评分</div><p className="mt-2 text-xl font-semibold">{record.score ?? '—'}{record.score !== null && <span className="ml-1 text-xs font-normal">分</span>}</p><p className="mt-1 text-xs text-muted-foreground">晨间精神 {record.energy ? `${record.energy}／5` : '未记录'}</p></div>
          <div className="rounded-xl border p-4"><div className="flex items-center gap-2 text-xs text-muted-foreground"><Waves className="h-4 w-4" />睡眠分段</div><p className="mt-2 text-xl font-semibold">{record.segmentCount}<span className="ml-1 text-xs font-normal">段</span></p><p className="mt-1 text-xs text-muted-foreground">{otherSegments.length ? `另有 ${otherSegments.length} 段小睡或短时记录` : '以主睡眠段展示阶段'}</p></div>
        </div>

        <section className="grid gap-5 rounded-xl border p-4 md:grid-cols-[minmax(240px,0.85fr)_minmax(0,1.15fr)] md:p-5">
          <div>
            <h3 className="text-sm font-semibold">主睡眠段阶段比例</h3>
            {stageData.length ? (
              <div className="relative mx-auto h-64 max-w-80">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={stageData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={68} outerRadius={94} paddingAngle={2} stroke="oklch(var(--card))" strokeWidth={2} isAnimationActive={false}>
                      {stageData.map((stage) => <Cell key={stage.key} fill={stage.color} />)}
                    </Pie>
                    <Tooltip formatter={(value, name) => [`${value} 分钟`, name]} contentStyle={{ borderRadius: 10, border: '1px solid oklch(var(--border))', background: 'oklch(var(--card))', color: 'oklch(var(--foreground))' }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-xs text-muted-foreground">已分期</span><strong className="mt-1 text-lg">{formatMinutes(stageTotal)}</strong><span className="text-xs text-muted-foreground">含清醒</span></div>
              </div>
            ) : <div className="empty-state mt-4 min-h-56">这一天没有可用的阶段时长。<br />总睡眠和起止时间仍保留。</div>}
          </div>
          <div className="flex flex-col justify-center">
            <h3 className="text-sm font-semibold">时长、占比与原始分段次数</h3>
            <div className="mt-3 divide-y">
              {STAGES.map((stage) => {
                const minutes = stage.minutes(record)
                const count = stage.count(record)
                const percent = minutes !== null && stageTotal > 0 ? minutes / stageTotal * 100 : null
                return <div key={stage.key} className="flex items-center gap-3 py-3"><span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: stage.color }} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-baseline justify-between gap-2"><span className="text-sm font-medium">{stage.name}</span><span className="text-sm font-semibold tabular-nums">{minutes === null ? '未记录' : formatMinutes(minutes)}</span></div><p className="mt-0.5 text-xs text-muted-foreground">{percent === null ? '没有可用占比' : `占已分期时间 ${percent.toFixed(1)}%`} · {count === null || count === undefined ? '次数未记录' : `${count} 个连续分段`}</p></div></div>
              })}
            </div>
          </div>
        </section>

        <section className="rounded-xl border p-4 md:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-sm font-semibold">夜间阶段时间轴</h3><p className="mt-1 text-xs text-muted-foreground">从入睡到醒来，颜色表示设备记录的连续状态</p></div>{mainSegment && <span className="data-chip">{timePart(mainSegment.bedtime)} — {timePart(mainSegment.wakeTime)}</span>}</div>
          {stages.length && stageSeconds > 0 ? (
            <div className="mt-5">
              <div className="flex h-16 w-full overflow-hidden rounded-lg border bg-muted" role="img" aria-label={`夜间阶段时间轴，共 ${stages.length} 个连续分段`}>
                {stages.map((stage, index) => {
                  const seconds = (new Date(stage.endTime).getTime() - new Date(stage.startTime).getTime()) / 1000
                  const label = `${STAGES.find((item) => item.key === stage.stage)?.name}，${timePart(stage.startTime)} 至 ${timePart(stage.endTime)}，${Math.round(seconds / 60)} 分钟`
                  return <div key={`${stage.startTime}-${index}`} className={`${stageClass[stage.stage]} h-full`} style={{ width: `${seconds / stageSeconds * 100}%` }} title={label} aria-label={label} />
                })}
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>{timePart(mainSegment?.bedtime ?? record.bedtime)}</span><span>{timePart(mainSegment?.wakeTime ?? record.wakeTime)}</span></div>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">{STAGES.map((stage) => <span key={stage.key} className="flex items-center gap-2 text-xs text-muted-foreground"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: stage.color }} />{stage.name}</span>)}</div>
            </div>
          ) : <div className="empty-state mt-4 min-h-28">原始导出没有提供这一天的逐段状态，无法绘制时间轴；上方时长和比例仍可查看。</div>}
        </section>

        {record.sleepSegments && record.sleepSegments.length > 1 && (
          <section className="rounded-xl border p-4 md:p-5"><h3 className="text-sm font-semibold">当天全部睡眠分段</h3><div className="mt-3 space-y-2">{record.sleepSegments.map((segment) => <div key={segment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm"><span>{timePart(segment.bedtime)} — {timePart(segment.wakeTime)}{segment.isMain && <span className="late-badge ml-2">主睡眠</span>}</span><span className="font-medium">{formatMinutes(segment.durationMin)}</span></div>)}</div></section>
        )}

        {(record.flags.length > 0 || record.note) && <section className="space-y-3 rounded-xl border p-4"><div className="flex flex-wrap gap-2">{record.flags.map((flag) => <FlagBadge key={flag} text={flag} />)}</div>{record.note && <p className="text-sm leading-6 text-muted-foreground"><span className="font-medium text-foreground">备注：</span>{record.note}</p>}</section>}

        <DialogFooter className="gap-2 sm:justify-between"><p className="text-left text-xs text-muted-foreground">数据来源：{record.source}</p><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>关闭</Button><Button type="button" onClick={() => { onOpenChange(false); onEdit(record) }}><Pencil className="h-4 w-4" />编辑这一天</Button></div></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
