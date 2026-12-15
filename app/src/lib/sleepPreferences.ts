export type SleepScheduleMode = 'single' | 'ranges'
export type SleepScheduleCategory = 'early' | 'reasonable' | 'late' | 'veryLate'

export interface SleepPreferences {
  mode: SleepScheduleMode
  earlyBefore: string
  lateAfter: string
  veryLateAfter: string
}

export interface AppPreferences {
  sleep: SleepPreferences
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  sleep: {
    mode: 'ranges',
    earlyBefore: '22:30',
    lateAfter: '23:30',
    veryLateAfter: '01:30',
  },
}

export const SCHEDULE_LABELS: Record<SleepScheduleCategory, string> = {
  early: '早睡',
  reasonable: '合理时段',
  late: '晚睡',
  veryLate: '极晚入睡',
}

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/
const isTime = (value: unknown): value is string => typeof value === 'string' && timePattern.test(value)

export function timeToMinutes(value: string): number {
  const [hour, minute] = value.split(':').map(Number)
  return hour * 60 + minute
}

// 夜间时间轴以傍晚为起点；00:00～11:59 视为跨过午夜后的时间。
export function nightMinutes(value: string): number {
  const minutes = timeToMinutes(value)
  return minutes < 12 * 60 ? minutes + 1440 : minutes
}

export function validSleepPreferences(value: SleepPreferences): boolean {
  if (!isTime(value.earlyBefore) || !isTime(value.lateAfter) || !isTime(value.veryLateAfter)) return false
  return nightMinutes(value.earlyBefore) < nightMinutes(value.lateAfter) && nightMinutes(value.lateAfter) < nightMinutes(value.veryLateAfter)
}

export function normalizePreferences(value: unknown): AppPreferences {
  if (!value || typeof value !== 'object') return DEFAULT_PREFERENCES
  const raw = (value as { sleep?: Partial<SleepPreferences> }).sleep
  if (!raw) return DEFAULT_PREFERENCES
  const next: SleepPreferences = {
    mode: raw.mode === 'single' ? 'single' : 'ranges',
    earlyBefore: isTime(raw.earlyBefore) ? raw.earlyBefore : DEFAULT_PREFERENCES.sleep.earlyBefore,
    lateAfter: isTime(raw.lateAfter) ? raw.lateAfter : DEFAULT_PREFERENCES.sleep.lateAfter,
    veryLateAfter: isTime(raw.veryLateAfter) ? raw.veryLateAfter : DEFAULT_PREFERENCES.sleep.veryLateAfter,
  }
  return validSleepPreferences(next) ? { sleep: next } : DEFAULT_PREFERENCES
}

export function sleepScheduleCategory(record: { bedtime: string | null; date: string }, preferences: SleepPreferences): SleepScheduleCategory | null {
  if (!record.bedtime) return null
  const bedtimeDate = record.bedtime.slice(0, 10)
  const hour = Number(record.bedtime.slice(11, 13))
  const isNight = bedtimeDate < record.date || (bedtimeDate === record.date && hour < 12)
  if (!isNight) return null
  const bedtime = nightMinutes(record.bedtime.slice(11, 16))
  if (preferences.mode === 'single') return bedtime > nightMinutes(preferences.lateAfter) ? 'late' : 'reasonable'
  if (bedtime <= nightMinutes(preferences.earlyBefore)) return 'early'
  if (bedtime <= nightMinutes(preferences.lateAfter)) return 'reasonable'
  if (bedtime <= nightMinutes(preferences.veryLateAfter)) return 'late'
  return 'veryLate'
}

export const isLateCategory = (category: SleepScheduleCategory | null): boolean => category === 'late' || category === 'veryLate'

export function scheduleDescription(record: { bedtime: string | null; date: string }, preferences: SleepPreferences): string {
  const category = sleepScheduleCategory(record, preferences)
  if (!category) return '作息区间无法判断'
  if (preferences.mode === 'single') return isLateCategory(category) ? `晚于 ${preferences.lateAfter} 入睡` : `不晚于 ${preferences.lateAfter} 入睡`
  return `${SCHEDULE_LABELS[category]} · 个人作息分区`
}
