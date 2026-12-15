import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CircleAlert, Footprints, HeartPulse, ImageUp, Plus, Route } from 'lucide-react'
import { toast } from 'sonner'
import { useHealth } from '@/hooks/useHealthData'
import { aggregateRuns, inTimeRange, yearsOf } from '@/lib/analytics'
import { formatDuration, fullDate, shortDate, timePart } from '@/lib/format'
import { StatCard } from '@/components/StatCard'
import { YearFilter } from '@/components/YearFilter'
import { OriginBadge, EstimateBadge, FlagBadge } from '@/components/RecordBadge'
import { RunDialog } from '@/components/RunDialog'
import { ScreenshotImportDialog } from '@/components/ScreenshotImportDialog'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PaginationControls } from '@/components/PaginationControls'
import { Button } from '@/components/ui/button'
import type { RunRecord } from '@/types/health'

export function RunningPage() {
  const { runs, upsertRun, deleteRun } = useHealth()
  const [year, setYear] = useState('all')
  const [month, setMonth] = useState('all')
  const [page, setPage] = useState(1)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [selected, setSelected] = useState<RunRecord | null>(null)
  const [draft, setDraft] = useState<RunRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<RunRecord | null>(null)
  const years = useMemo(() => yearsOf(runs), [runs])
  const filtered = useMemo(() => runs.filter((run) => inTimeRange(run, year, month)).sort((a, b) => b.startTime.localeCompare(a.startTime)), [runs, year, month])
  const chartData = useMemo(() => aggregateRuns(filtered, year, month), [filtered, year, month])
  const totalDistance = filtered.reduce((sum, run) => sum + run.distanceKm, 0)
  const hrs = filtered.map((run) => run.avgHr).filter((value): value is number => value !== null)
  const flagged = filtered.filter((run) => run.flags.some((flag) => flag.includes('异常') || flag.includes('待核对'))).length
  const estimated = filtered.filter((run) => run.cadenceEstimated || run.strideEstimated).length
  const rangeDescription = year === 'all'
    ? '默认展示全部历史，按年汇总'
    : month === 'all' ? `${year} 年记录，按月汇总` : `${year} 年 ${Number(month)} 月记录，按日汇总`
  const chartDescription = year === 'all' ? '每年累计公里数' : month === 'all' ? '每月累计公里数，空月份显示为 0' : '每日累计公里数，无跑步日期显示为 0'
  const pageSize = 8
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pages)
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  function edit(record: RunRecord) { setSelected(record); setDraft(null); setDialogOpen(true) }
  function add() { setSelected(null); setDraft(null); setDialogOpen(true) }
  function save(record: RunRecord) {
    const message = selected ? '跑步记录已更新，图表已同步' : draft ? '截图记录已导入，图表已同步' : '跑步记录已新增，图表已同步'
    upsertRun(record)
    setDraft(null)
    toast.success(message)
  }
  function closeDialog(open: boolean) { setDialogOpen(open); if (!open) setDraft(null) }

  return (
    <div className="space-y-6">
      <div className="page-heading">
        <div><h1>跑步档案</h1><p>回看每一次跑步，也看见长期节奏。距离汇总保留原始记录，异常指标单独提示。</p></div>
        <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setImportOpen(true)}><ImageUp className="h-4 w-4" />截图导入</Button><Button onClick={add}><Plus className="h-4 w-4" />新增跑步</Button></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <YearFilter years={years} value={year} month={month} onChange={(value) => { setYear(value); setMonth('all'); setPage(1) }} onMonthChange={(value) => { setMonth(value); setPage(1) }} />
        <p className="text-xs text-muted-foreground">{rangeDescription}</p>
      </div>
      <div className="stats-grid">
        <StatCard label="累计跑量" value={`${totalDistance.toFixed(2)} km`} detail={`${filtered.length} 次跑步记录`} icon={Route} />
        <StatCard label="平均每次" value={`${filtered.length ? (totalDistance / filtered.length).toFixed(2) : '0.00'} km`} detail="按当前筛选范围计算" icon={Footprints} />
        <StatCard label="平均心率" value={hrs.length ? `${Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length)} 次／分` : '—'} detail={`${hrs.length} 条有设备心率`} icon={HeartPulse} />
        <StatCard label="待核对记录" value={`${flagged} 条`} detail="保留原值，不影响距离追溯" icon={CircleAlert} />
      </div>
      <section className="panel">
        <div className="panel-heading"><div><h2>跑量趋势</h2><p>{chartDescription}，新增或修改后自动重算</p></div><span className="data-chip">{estimated} 条含估算指标</span></div>
        {chartData.length ? <div className="h-72 w-full" aria-label="跑量柱状图"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}><CartesianGrid vertical={false} stroke="var(--chart-grid)" /><XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} /><YAxis tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} /><Tooltip cursor={{ fill: 'var(--chart-cursor)' }} formatter={(value) => [`${value} 公里`, '累计跑量']} contentStyle={{ borderRadius: 10, border: '1px solid oklch(var(--border))', background: 'oklch(var(--card))', color: 'oklch(var(--foreground))' }} /><Bar isAnimationActive={false} dataKey="distance" fill="oklch(var(--primary))" radius={[5, 5, 0, 0]} maxBarSize={52} /></BarChart></ResponsiveContainer></div> : <div className="empty-state">当前范围还没有跑步记录，点击“新增跑步”开始维护。</div>}
      </section>
      <section className="panel overflow-hidden">
        <div className="panel-heading"><div><h2>跑步时间轴</h2><p>每次跑步按实际开始时间排列，点击编辑查看完整字段</p></div><span className="data-chip">{filtered.length} 条</span></div>
        <div className="hidden overflow-x-auto md:block"><table className="data-table"><thead><tr><th>开始时间</th><th>距离</th><th>用时</th><th>平均心率</th><th>平均步频</th><th>平均步幅</th><th>来源</th><th><span className="sr-only">操作</span></th></tr></thead><tbody>{visible.map((run) => <tr key={run.id}><td><div className="font-medium">{shortDate(run.date)} <span className="text-muted-foreground">{timePart(run.startTime)}</span></div>{run.flags.length > 0 && <div className="mt-1"><FlagBadge text={run.flags[0]} /></div>}</td><td className="font-semibold">{run.distanceKm.toFixed(2)} km</td><td>{formatDuration(run.durationSec)}</td><td>{run.avgHr ?? '—'}</td><td><span className="inline-flex items-center gap-1">{run.avgCadence ?? '—'}{run.cadenceEstimated && <EstimateBadge />}</span></td><td><span className="inline-flex items-center gap-1">{run.avgStrideM ?? '—'}{run.strideEstimated && <EstimateBadge />}</span></td><td><OriginBadge origin={run.origin} /></td><td><Button variant="ghost" size="sm" onClick={() => edit(run)}>编辑</Button></td></tr>)}</tbody></table></div>
        <div className="space-y-3 md:hidden">{visible.map((run) => <article className="mobile-record" key={run.id}><div className="flex items-start justify-between gap-3"><div><p className="font-medium">{shortDate(run.date)} · {timePart(run.startTime)}</p><p className="mt-1 text-xl font-semibold">{run.distanceKm.toFixed(2)} <span className="text-sm font-normal">km</span></p></div><Button variant="ghost" size="sm" onClick={() => edit(run)}>编辑</Button></div><div className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground"><span>用时<br /><b className="text-foreground">{formatDuration(run.durationSec)}</b></span><span>心率<br /><b className="text-foreground">{run.avgHr ?? '—'}</b></span><span>步频<br /><b className="text-foreground">{run.avgCadence ?? '—'}{run.cadenceEstimated ? ' 估' : ''}</b></span></div></article>)}</div>
        {!visible.length && <div className="empty-state">没有符合条件的记录。</div>}
        <PaginationControls label="跑步记录分页" currentPage={currentPage} totalPages={pages} onChange={setPage} />
      </section>
      {importOpen && <ScreenshotImportDialog open kind="run" onOpenChange={setImportOpen} onResult={(result) => { if ('distanceKm' in result.draft) { setSelected(null); setDraft(result.draft); setDialogOpen(true) } }} />}
      {dialogOpen && <RunDialog open onOpenChange={closeDialog} record={selected} draft={draft} onSave={save} onDelete={setDeleteTarget} />}
      <ConfirmDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)} title="删除这次跑步？" description={deleteTarget ? `${fullDate(deleteTarget.date)} 的 ${deleteTarget.distanceKm.toFixed(2)} 公里记录将被删除，月度和年度跑量会同步减少。此操作可通过备份恢复。` : ''} confirmLabel="删除记录" destructive onConfirm={() => { if (deleteTarget) { deleteRun(deleteTarget.id); toast.success('跑步记录已删除，汇总已更新') }; setDeleteTarget(null) }} />
    </div>
  )
}
