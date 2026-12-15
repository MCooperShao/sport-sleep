import type { RunRecord, SleepRecord } from '@/types/health'
import { DEFAULT_PREFERENCES, isLateCategory, sleepScheduleCategory, type SleepPreferences, type SleepScheduleCategory } from '@/lib/sleepPreferences'

export type TimeGranularity = 'year' | 'month' | 'day'

interface Period {
  key: string
  label: string
  fullLabel: string
  totalDays: number
}

export interface RunAggregate extends Period {
  distance: number
  count: number
}

export interface SleepAggregate extends Period {
  days: number
  lateRate: number | null
  earlyRate: number | null
  reasonableRate: number | null
  lateShare: number | null
  veryLateRate: number | null
  avgScore: number | null
  avgDuration: number | null
}

export interface SleepTimeAggregate extends Period {
  days: number
  bedDays: number
  wakeDays: number
  bedtime: number | null
  wakeTime: number | null
}

export function yearsOf(records: Array<{ date: string }>): string[] {
  return Array.from(new Set(records.map((record) => record.date.slice(0, 4)))).sort((a, b) => Number(b) - Number(a))
}

export function granularityOf(year: string, month: string): TimeGranularity {
  if (year === 'all') return 'year'
  return month === 'all' ? 'month' : 'day'
}

export function inTimeRange(record: { date: string }, year: string, month = 'all'): boolean {
  if (year !== 'all' && !record.date.startsWith(`${year}-`)) return false
  return month === 'all' || record.date.slice(5, 7) === month.padStart(2, '0')
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function periodsFor(records: Array<{ date: string }>, year: string, month: string): Period[] {
  if (year === 'all') {
    const years = yearsOf(records).map(Number).sort((a, b) => a - b)
    if (!years.length) return []
    const result: Period[] = []
    for (let value = years[0]; value <= years[years.length - 1]; value += 1) {
      result.push({ key: String(value), label: `${value} 年`, fullLabel: `${value} 年`, totalDays: isLeapYear(value) ? 366 : 365 })
    }
    return result
  }
  const numericYear = Number(year)
  if (month !== 'all') {
    const numericMonth = Number(month)
    return Array.from({ length: daysInMonth(numericYear, numericMonth) }, (_, index) => {
      const day = index + 1
      return {
        key: `${year}-${pad(numericMonth)}-${pad(day)}`,
        label: `${day} 日`,
        fullLabel: `${year} 年 ${numericMonth} 月 ${day} 日`,
        totalDays: 1,
      }
    })
  }
  return Array.from({ length: 12 }, (_, index) => {
    const value = index + 1
    return {
      key: `${year}-${pad(value)}`,
      label: `${value} 月`,
      fullLabel: `${year} 年 ${value} 月`,
      totalDays: daysInMonth(numericYear, value),
    }
  })
}

function periodKey(date: string, granularity: TimeGranularity): string {
  if (granularity === 'year') return date.slice(0, 4)
  if (granularity === 'month') return date.slice(0, 7)
  return date
}

function groupedRecords<T extends { date: string }>(records: T[], granularity: TimeGranularity): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  records.forEach((record) => {
    const key = periodKey(record.date, granularity)
    groups.set(key, [...(groups.get(key) ?? []), record])
  })
  return groups
}

function average(values: Array<number | null>): number | null {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value))
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null
}

export function aggregateRuns(records: RunRecord[], year: string, month = 'all'): RunAggregate[] {
  const granularity = granularityOf(year, month)
  const groups = groupedRecords(records, granularity)
  return periodsFor(records, year, month).map((period) => {
    const items = groups.get(period.key) ?? []
    return {
      ...period,
      distance: Number(items.reduce((sum, item) => sum + item.distanceKm, 0).toFixed(2)),
      count: items.length,
    }
  })
}

export function aggregateSleep(records: SleepRecord[], year: string, month = 'all', preferences: SleepPreferences = DEFAULT_PREFERENCES.sleep): SleepAggregate[] {
  const granularity = granularityOf(year, month)
  const groups = groupedRecords(records, granularity)
  return periodsFor(records, year, month).map((period) => {
    const items = groups.get(period.key) ?? []
    const categories = items.map((item) => sleepScheduleCategory(item, preferences))
    const judged = categories.filter((category): category is SleepScheduleCategory => category !== null)
    const count = (category: SleepScheduleCategory) => judged.filter((value) => value === category).length
    const percentage = (value: number) => judged.length ? Number((value / judged.length * 100).toFixed(1)) : null
    const lateCount = judged.filter(isLateCategory).length
    const avgScore = average(items.map((item) => item.score && item.score > 0 ? item.score : null))
    const avgDuration = average(items.map((item) => item.durationMin))
    return {
      ...period,
      days: items.length,
      lateRate: percentage(lateCount),
      earlyRate: percentage(count('early')),
      reasonableRate: percentage(count('reasonable')),
      lateShare: percentage(count('late')),
      veryLateRate: percentage(count('veryLate')),
      avgScore: avgScore === null ? null : Number(avgScore.toFixed(1)),
      avgDuration: avgDuration === null ? null : Number((avgDuration / 60).toFixed(2)),
    }
  })
}

function utcDate(value: string): number {
  const [year, month, day] = value.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

// 将前一晚 23:xx 映射到 23:xx，将当天 00:xx／醒来时间映射到“次日”。
// 这样跨午夜记录可以正确连线，23:50 与 00:10 的平均也会是 00:00，而不是中午。
function minutesFromPreviousMidnight(iso: string | null, recordDate: string): number | null {
  if (!iso) return null
  const [date, time] = iso.split('T')
  if (!date || !time) return null
  const [hour, minute] = time.split(':').map(Number)
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null
  const dayOffset = Math.round((utcDate(date) - utcDate(recordDate)) / 86400000)
  return 1440 + dayOffset * 1440 + hour * 60 + minute
}

function nightTimes(record: SleepRecord): { bedtime: number | null; wakeTime: number | null } {
  if (!record.bedtime) return { bedtime: null, wakeTime: null }
  const bedtimeDate = record.bedtime.slice(0, 10)
  const bedtimeHour = Number(record.bedtime.slice(11, 13))
  const isNight = bedtimeDate < record.date || (bedtimeDate === record.date && bedtimeHour < 12)
  if (!isNight) return { bedtime: null, wakeTime: null }
  return {
    bedtime: minutesFromPreviousMidnight(record.bedtime, record.date),
    wakeTime: minutesFromPreviousMidnight(record.wakeTime, record.date),
  }
}

export function aggregateSleepTimes(records: SleepRecord[], year: string, month = 'all'): SleepTimeAggregate[] {
  const granularity = granularityOf(year, month)
  const groups = groupedRecords(records, granularity)
  return periodsFor(records, year, month).map((period) => {
    const items = groups.get(period.key) ?? []
    const times = items.map(nightTimes)
    const bedtime = average(times.map((item) => item.bedtime))
    const wakeTime = average(times.map((item) => item.wakeTime))
    return {
      ...period,
      days: items.length,
      bedDays: times.filter((item) => item.bedtime !== null).length,
      wakeDays: times.filter((item) => item.wakeTime !== null).length,
      bedtime: bedtime === null ? null : Number(bedtime.toFixed(1)),
      wakeTime: wakeTime === null ? null : Number(wakeTime.toFixed(1)),
    }
  })
}

export function sleepAdvice(records: SleepRecord[], preferences: SleepPreferences = DEFAULT_PREFERENCES.sleep): string[] {
  const recent = records.map((record) => ({ record, category: sleepScheduleCategory(record, preferences) })).filter((item) => item.category !== null).slice(0, 30)
  if (!recent.length) return ['先积累几晚睡眠记录，再观察适合自己的作息规律。']
  const advice: string[] = []
  const lateCount = recent.filter((item) => isLateCategory(item.category)).length
  const lateRate = lateCount / recent.length
  if (lateRate >= 0.5) {
    advice.push(`最近 ${recent.length} 条可判断记录中有 ${lateCount} 条晚于 ${preferences.lateAfter} 入睡。先选最容易调整的一天，把睡前准备提前 20 分钟。`)
  } else {
    advice.push(`最近 ${recent.length} 条可判断记录中，${Math.round(lateRate * 100)}% 晚于 ${preferences.lateAfter}${preferences.mode === 'ranges' ? '（含极晚）' : ''}。保持当前节奏，继续观察早起精神。`)
  }
  const energy = recent.map((item) => item.record.energy).filter((value): value is number => value !== null)
  if (energy.length >= 3) {
    const avg = energy.reduce((sum, value) => sum + value, 0) / energy.length
    advice.push(`已记录 ${energy.length} 次晨间精神，平均 ${avg.toFixed(1)}／5。把评分与前一晚入睡时间对照，比单看深睡比例更有参考意义。`)
  } else {
    advice.push('再补充至少 3 次晨间精神评分，就能开始对照“睡得够”与“醒后恢复感”。')
  }
  return advice
}
