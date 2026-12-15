import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Clock3 } from 'lucide-react'
import type { SleepAggregate, TimeGranularity } from '@/lib/analytics'
import type { SleepPreferences } from '@/lib/sleepPreferences'

interface SleepScheduleChartProps {
  data: SleepAggregate[]
  granularity: TimeGranularity
  preferences: SleepPreferences
}

const rangeSeries = [
  { key: 'earlyRate', name: '早睡', color: 'var(--sleep-deep)' },
  { key: 'reasonableRate', name: '合理时段', color: 'var(--sleep-light)' },
  { key: 'lateShare', name: '晚睡', color: 'oklch(var(--primary))' },
  { key: 'veryLateRate', name: '极晚入睡', color: 'var(--sleep-awake)' },
] as const

export function SleepScheduleChart({ data, granularity, preferences }: SleepScheduleChartProps) {
  const ranges = preferences.mode === 'ranges'
  const period = granularity === 'day' ? '按日展示' : granularity === 'month' ? '按月汇总' : '按年汇总'
  return (
    <section className="panel min-w-0">
      <div className="panel-heading"><div><h2>{ranges ? '作息分区与评分趋势' : '晚睡与评分趋势'}</h2><p>{period}；{ranges ? '堆叠柱为各作息区间占比，总和为 100%' : `柱形为晚于 ${preferences.lateAfter} 入睡的比例`}，折线为{granularity === 'day' ? '' : '平均'}评分</p></div><Clock3 className="h-5 w-5 text-primary" /></div>
      {data.length ? <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 12, right: 0, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} />
            <YAxis yAxisId="schedule" domain={[0, 100]} allowDataOverflow tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} />
            <YAxis yAxisId="score" orientation="right" domain={[0, 100]} hide />
            <Tooltip formatter={(value, name) => [value === null || value === undefined ? '—' : `${value}${typeof name === 'string' && name.includes('评分') ? ' 分' : '%'}`, name]} contentStyle={{ borderRadius: 10, border: '1px solid oklch(var(--border))', background: 'oklch(var(--card))', color: 'oklch(var(--foreground))' }} />
            {ranges ? rangeSeries.map((series) => <Bar key={series.key} isAnimationActive={false} yAxisId="schedule" dataKey={series.key} name={series.name} stackId="schedule" fill={series.color} maxBarSize={44} />) : <Bar isAnimationActive={false} yAxisId="schedule" dataKey="lateRate" name="晚睡率" fill="oklch(var(--primary))" radius={[5, 5, 0, 0]} maxBarSize={44} />}
            {ranges && <Legend verticalAlign="top" align="right" iconSize={9} wrapperStyle={{ fontSize: 12, paddingBottom: 12 }} />}
            <Line isAnimationActive={false} yAxisId="score" type="monotone" dataKey="avgScore" name={granularity === 'day' ? '睡眠评分' : '平均评分'} stroke="var(--sleep-score)" strokeWidth={2.5} dot={{ r: 3, fill: 'var(--sleep-score)' }} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div> : <div className="empty-state">当前范围还没有睡眠记录。</div>}
      <p className="mt-3 text-xs leading-5 text-muted-foreground">没有可判断入睡时间的日期保留为空，不计作 0%；没有评分时折线断开，不连接相邻日期。</p>
    </section>
  )
}
