import { useMemo, useState } from 'react'
import { BedDouble, CircleGauge, ImageUp, Lightbulb, Moon, Plus, Settings2, Sunrise } from 'lucide-react'
import { toast } from 'sonner'
import { useHealth } from '@/hooks/useHealthData'
import { usePreferences } from '@/hooks/usePreferences'
import { isLateCategory, SCHEDULE_LABELS, sleepScheduleCategory } from '@/lib/sleepPreferences'
import { aggregateSleep, aggregateSleepTimes, granularityOf, inTimeRange, sleepAdvice, yearsOf } from '@/lib/analytics'
import { formatMinutes, fullDate, shortDate, timePart } from '@/lib/format'
import { StatCard } from '@/components/StatCard'
import { YearFilter } from '@/components/YearFilter'
import { OriginBadge, FlagBadge } from '@/components/RecordBadge'
import { SleepDialog } from '@/components/SleepDialog'
import { ScreenshotImportDialog } from '@/components/ScreenshotImportDialog'
import { MorningDialog } from '@/components/MorningDialog'
import { SleepRhythmChart } from '@/components/SleepRhythmChart'
import { SleepDetailDialog } from '@/components/SleepDetailDialog'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PaginationControls } from '@/components/PaginationControls'
import { SleepPreferencesDialog } from '@/components/SleepPreferencesDialog'
import { SleepScheduleChart } from '@/components/SleepScheduleChart'
import { Button } from '@/components/ui/button'
import type { SleepRecord } from '@/types/health'

export function SleepPage() {
  const { sleepDays, upsertSleep, deleteSleep } = useHealth()
  const { preferences } = usePreferences()
  const [preferencesOpen, setPreferencesOpen] = useState(false)
  const [year, setYear] = useState('all')
  const [month, setMonth] = useState('all')
  const [page, setPage] = useState(1)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [morningOpen, setMorningOpen] = useState(false)
  const [selected, setSelected] = useState<SleepRecord | null>(null)
  const [detailRecord, setDetailRecord] = useState<SleepRecord | null>(null)
  const [draft, setDraft] = useState<SleepRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SleepRecord | null>(null)
  const years = useMemo(() => yearsOf(sleepDays), [sleepDays])
  const filtered = useMemo(() => sleepDays.filter((record) => inTimeRange(record, year, month)).sort((a, b) => b.date.localeCompare(a.date)), [sleepDays, year, month])
  const chartData = useMemo(() => aggregateSleep(filtered, year, month, preferences.sleep), [filtered, year, month, preferences.sleep])
  const rhythmData = useMemo(() => aggregateSleepTimes(filtered, year, month), [filtered, year, month])
  const granularity = granularityOf(year, month)
  const judgedRecords = filtered.filter((record) => sleepScheduleCategory(record, preferences.sleep) !== null)
  const lateCount = judgedRecords.filter((record) => isLateCategory(sleepScheduleCategory(record, preferences.sleep))).length
  const lateRate = judgedRecords.length ? lateCount / judgedRecords.length * 100 : null
  const durations = filtered.map((record) => record.durationMin).filter((value): value is number => value !== null)
  const scores = filtered.map((record) => record.score).filter((value): value is number => value !== null && value > 0)
  const energies = filtered.map((record) => record.energy).filter((value): value is number => value !== null)
  const avg = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
  const avgDuration = avg(durations), avgScore = avg(scores), avgEnergy = avg(energies)
  const advice = useMemo(() => sleepAdvice(sleepDays, preferences.sleep), [sleepDays, preferences.sleep])
  const pageSize = 8, pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pages)
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  function edit(record: SleepRecord) { setSelected(record); setDraft(null); setDialogOpen(true) }
  function add() { setSelected(null); setDraft(null); setDialogOpen(true) }
  function save(record: SleepRecord) {
    const message = selected ? '睡眠记录已更新，图表已同步' : draft ? '截图记录已导入，图表已同步' : '睡眠记录已新增，图表已同步'
    upsertSleep(record)
    setDraft(null)
    toast.success(message)
  }
  function closeDialog(open: boolean) { setDialogOpen(open); if (!open) setDraft(null) }
  function scheduleBadge(record: SleepRecord) {
    const category = sleepScheduleCategory(record, preferences.sleep)
    if (!category || (preferences.sleep.mode === 'single' && !isLateCategory(category))) return null
    return <span className={isLateCategory(category) ? 'late-badge' : 'data-chip'}>{SCHEDULE_LABELS[category]}</span>
  }

  return (
    <div className="space-y-6">
      <div className="page-heading"><div><h1>睡眠记录</h1><p>围绕个人作息、夜醒和晨间恢复感整理记录。设备分期用于观察趋势，不作为医学诊断。</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setPreferencesOpen(true)}><Settings2 className="h-4 w-4" />作息设置</Button><Button variant="outline" onClick={() => setMorningOpen(true)}><Sunrise className="h-4 w-4" />记录今晨</Button><Button variant="outline" onClick={() => setImportOpen(true)}><ImageUp className="h-4 w-4" />截图导入</Button><Button onClick={add}><Plus className="h-4 w-4" />新增睡眠</Button></div></div>
      <div className="flex flex-wrap items-center justify-between gap-3"><YearFilter years={years} value={year} month={month} onChange={(value) => { setYear(value); setMonth('all'); setPage(1) }} onMonthChange={(value) => { setMonth(value); setPage(1) }} /><p className="text-xs text-muted-foreground">无记录日期不参与均值，也不直接解释为未睡</p></div>
      <div className="stats-grid">
        <StatCard label="晚睡比例" value={lateRate === null ? '—' : `${lateRate.toFixed(1)}%`} detail={`${lateCount}／${judgedRecords.length} 条晚于 ${preferences.sleep.lateAfter}${preferences.sleep.mode === 'ranges' ? '（含极晚）' : ''}`} icon={Moon} />
        <StatCard label="平均夜间睡眠" value={avgDuration === null ? '—' : `${(avgDuration / 60).toFixed(1)} 小时`} detail="按主睡眠段计算" icon={BedDouble} />
        <StatCard label="平均睡眠评分" value={avgScore === null ? '—' : avgScore.toFixed(1)} detail={`${scores.length} 天有设备评分`} icon={CircleGauge} />
        <StatCard label="晨间精神" value={avgEnergy === null ? '—' : `${avgEnergy.toFixed(1)}／5`} detail={energies.length ? `${energies.length} 次主观记录` : '点击“记录今晨”开始积累'} icon={Sunrise} />
      </div>
      <SleepRhythmChart data={rhythmData} granularity={granularity} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <SleepScheduleChart data={chartData} granularity={granularity} preferences={preferences.sleep} />
        <aside className="advice-panel"><div className="flex items-center gap-2"><Lightbulb className="h-5 w-5 text-primary" /><h2>接下来只做两件事</h2></div><ol className="mt-5 space-y-4">{advice.map((item, index) => <li key={item} className="flex gap-3 text-sm leading-6"><span className="advice-number">{index + 1}</span><span>{item}</span></li>)}</ol><p className="mt-6 border-t border-border pt-4 text-xs leading-5 text-muted-foreground">建议只根据现有记录生成。持续或严重的白天困倦，建议寻求专业评估。</p></aside>
      </div>
      <section className="panel overflow-hidden"><div className="panel-heading"><div><h2>每日睡眠</h2><p>一天可能包含多段记录，作息分类只统计可判断的夜间入睡段</p></div><span className="data-chip">{filtered.length} 天</span></div>
        <div className="hidden overflow-x-auto md:block"><table className="data-table"><thead><tr><th>日期</th><th>入睡</th><th>醒来</th><th>夜间睡眠</th><th>清醒</th><th>评分</th><th>晨间精神</th><th>来源</th><th><span className="sr-only">操作</span></th></tr></thead><tbody>{visible.map((record) => <tr key={record.id} className="cursor-pointer" onClick={() => setDetailRecord(record)}><td><button type="button" className="text-left font-medium underline decoration-border underline-offset-4 hover:text-primary" onClick={() => setDetailRecord(record)}>{shortDate(record.date)}</button><div className="mt-1 flex flex-wrap gap-1">{scheduleBadge(record)}{record.flags.length > 0 && <FlagBadge text={record.flags[0]} />}</div></td><td>{timePart(record.bedtime)}</td><td>{timePart(record.wakeTime)}</td><td>{formatMinutes(record.durationMin)}<div className="text-xs text-muted-foreground">{record.deepMin !== null && record.deepMin !== undefined ? `深睡 ${record.deepMin} 分` : '阶段未记录'}</div></td><td>{record.awakeMin === null || record.awakeMin === undefined ? '—' : `${record.awakeMin} 分`}<div className="text-xs text-muted-foreground">{record.awakeCount === null || record.awakeCount === undefined ? '次数未记录' : `${record.awakeCount} 次`}</div></td><td>{record.score ? record.score : '—'}</td><td>{record.energy ? `${record.energy}／5` : '—'}</td><td><OriginBadge origin={record.origin} /></td><td><div className="flex gap-1" onClick={(event) => event.stopPropagation()}><Button variant="ghost" size="sm" onClick={() => setDetailRecord(record)}>详情</Button><Button variant="ghost" size="sm" onClick={() => edit(record)}>编辑</Button></div></td></tr>)}</tbody></table></div>
        <div className="space-y-3 md:hidden">{visible.map((record) => <article className="mobile-record cursor-pointer" key={record.id} onClick={() => setDetailRecord(record)}><div className="flex items-start justify-between gap-3"><button type="button" className="text-left" onClick={() => setDetailRecord(record)}><p className="font-medium">{shortDate(record.date)} {scheduleBadge(record)}</p><p className="mt-1 text-xl font-semibold">{record.durationMin === null ? '—' : `${(record.durationMin / 60).toFixed(1)} 小时`}</p></button><div className="flex gap-1" onClick={(event) => event.stopPropagation()}><Button variant="ghost" size="sm" onClick={() => setDetailRecord(record)}>详情</Button><Button variant="ghost" size="sm" onClick={() => edit(record)}>编辑</Button></div></div><div className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground"><span>入睡<br /><b className="text-foreground">{timePart(record.bedtime)}</b></span><span>评分<br /><b className="text-foreground">{record.score || '—'}</b></span><span>精神<br /><b className="text-foreground">{record.energy ? `${record.energy}／5` : '—'}</b></span></div></article>)}</div>
        {!visible.length && <div className="empty-state">没有符合条件的记录。</div>}
        <PaginationControls label="睡眠记录分页" currentPage={currentPage} totalPages={pages} onChange={setPage} />
      </section>
      {preferencesOpen && <SleepPreferencesDialog open onOpenChange={setPreferencesOpen} />}
      {detailRecord && <SleepDetailDialog open record={detailRecord} onOpenChange={(open) => { if (!open) setDetailRecord(null) }} onEdit={edit} />}
      {importOpen && <ScreenshotImportDialog open kind="sleep" onOpenChange={setImportOpen} onResult={(result) => { if ('durationMin' in result.draft) { setSelected(null); setDraft(result.draft); setDialogOpen(true) } }} />}
      {dialogOpen && <SleepDialog open onOpenChange={closeDialog} record={selected} draft={draft} existingDates={sleepDays.map((record) => record.date)} onSave={save} onDelete={setDeleteTarget} />}
      {morningOpen && <MorningDialog open onOpenChange={setMorningOpen} />}
      <ConfirmDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)} title="删除这一天的睡眠记录？" description={deleteTarget ? `${fullDate(deleteTarget.date)} 的睡眠与晨间记录将被删除，相关趋势会同步更新。此操作可通过备份恢复。` : ''} confirmLabel="删除记录" destructive onConfirm={() => { if (deleteTarget) { deleteSleep(deleteTarget.id); toast.success('睡眠记录已删除，汇总已更新') }; setDeleteTarget(null) }} />
    </div>
  )
}
