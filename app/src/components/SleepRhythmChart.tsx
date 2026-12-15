import { CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import type { SleepTimeAggregate, TimeGranularity } from '@/lib/analytics'

interface SleepRhythmChartProps {
  data: SleepTimeAggregate[]
  granularity: TimeGranularity
}

type ChartPoint = SleepTimeAggregate & { missingMarker: number | null }

export function formatSleepClock(minutes: number): string {
  const rounded = Math.round(minutes)
  const dayOffset = Math.floor(rounded / 1440)
  const clock = ((rounded % 1440) + 1440) % 1440
  const hour = Math.floor(clock / 60)
  const minute = clock % 60
  return `${dayOffset > 0 ? '次日 ' : ''}${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

const tooltipStyle = {
  borderRadius: 10,
  border: '1px solid oklch(var(--border))',
  background: 'oklch(var(--card))',
  color: 'oklch(var(--foreground))',
}

export function SleepRhythmChart({ data, granularity }: SleepRhythmChartProps) {
  const description = granularity === 'day'
    ? '逐日展示实际入睡与醒来时间'
    : granularity === 'month' ? '逐月展示有夜间记录日期的平均入睡与醒来时间' : '逐年展示有夜间记录日期的平均入睡与醒来时间'
  const values = data.flatMap((point) => [point.bedtime, point.wakeTime]).filter((value): value is number => value !== null)
  const heading = <div className="panel-heading"><div><h2>入睡与醒来节奏</h2><p>{description}</p></div><span className="data-chip">越靠上，时间越晚</span></div>
  if (!values.length) {
    return <section className="panel">{heading}<div className="empty-state">当前范围没有可用于绘制趋势的夜间入睡／醒来时间。</div></section>
  }

  const rawMin = Math.min(...values)
  const rawMax = Math.max(...values)
  const domain: [number, number] = [
    Math.floor((rawMin - 60) / 120) * 120,
    Math.ceil((rawMax + 60) / 120) * 120,
  ]
  if (domain[1] - domain[0] < 240) domain[1] = domain[0] + 240
  const allTicks: number[] = []
  for (let value = domain[0]; value <= domain[1]; value += 120) allTicks.push(value)
  const skip = Math.max(1, Math.ceil(allTicks.length / 8))
  const ticks = allTicks.filter((_, index) => index % skip === 0)
  if (ticks[ticks.length - 1] !== domain[1]) ticks.push(domain[1])
  const chartData: ChartPoint[] = data.map((point) => ({
    ...point,
    missingMarker: point.bedtime === null && point.wakeTime === null
      ? domain[0] + (domain[1] - domain[0]) * 0.035
      : null,
  }))

  return (
    <section className="panel">
      {heading}
      <div className="h-80 w-full" aria-label="入睡与醒来时间趋势图">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="label" interval={granularity === 'day' ? 4 : 0} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} />
            <YAxis domain={domain} ticks={ticks} tickFormatter={formatSleepClock} tickLine={false} axisLine={false} width={76} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(_, payload) => {
                const point = payload[0]?.payload as ChartPoint | undefined
                if (!point) return ''
                return granularity === 'day' ? point.fullLabel : `${point.fullLabel} · ${point.days} 天有睡眠记录`
              }}
              formatter={(value, name, item) => {
                const point = item.payload as ChartPoint
                const dataKey = String(item.dataKey)
                if (dataKey === 'missingMarker') return [point.days ? '无夜间起止时间' : '无记录', '数据状态']
                const sample = granularity === 'day' ? '' : ` · ${dataKey === 'bedtime' ? point.bedDays : point.wakeDays} 天均值`
                return [`${formatSleepClock(Number(value))}${sample}`, name]
              }}
            />
            <Legend verticalAlign="top" align="right" wrapperStyle={{ paddingBottom: 14, fontSize: 12 }} />
            <Line isAnimationActive={false} type="monotone" dataKey="bedtime" name="入睡时间" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3, fill: 'var(--primary)' }} activeDot={{ r: 5 }} connectNulls={false} />
            <Line isAnimationActive={false} type="monotone" dataKey="wakeTime" name="醒来时间" stroke="var(--sleep-score)" strokeWidth={2.5} dot={{ r: 3, fill: 'var(--sleep-score)' }} activeDot={{ r: 5 }} connectNulls={false} />
            <Scatter isAnimationActive={false} dataKey="missingMarker" name="无记录／无夜间时间" fill="var(--muted-foreground)" fillOpacity={0.35} shape="diamond" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">横轴保留空日期或空周期；断线和灰色菱形表示缺失，不代表没有睡觉。白天小睡不参与夜间均值。</p>
    </section>
  )
}
