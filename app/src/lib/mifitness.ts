import Papa from 'papaparse'
import type { HealthData, RunRecord, SleepRecord, SleepSegment, SleepStage, SleepStageInterval } from '@/types/health'

const TIMEZONE = 'Asia/Shanghai'
const ZONE_OFFSET_MS = 8 * 60 * 60 * 1000
const REQUIRED_FILES = {
  sport: '_hlth_center_sport_record.csv',
  aggregated: '_hlth_center_aggregated_fitness_data.csv',
  fitness: '_hlth_center_fitness_data.csv',
} as const

type RequiredFileKind = keyof typeof REQUIRED_FILES
type CsvRow = Record<string, string>
type RawValue = Record<string, unknown>

interface RawSleepSegment extends Omit<SleepSegment, 'id' | 'isMain'> {
  bedEpoch: number
  wakeEpoch: number
  dailyDate: string | null
  sourceKey: string
}

export interface MiFitnessImportResult {
  data: HealthData
  accountId: string | null
  fileNames: string[]
  rowsScanned: number
  warnings: string[]
}

export interface MiFitnessProgress {
  percent: number
  label: string
  rowsScanned: number
}

const numberValue = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
const integerValue = (value: unknown): number | null => {
  const parsed = numberValue(value)
  return parsed === null ? null : Math.round(parsed)
}
const epochValue = (value: unknown): number | null => {
  let parsed = numberValue(value)
  if (parsed === null || parsed <= 0) return null
  if (parsed > 1_000_000_000_000) parsed /= 1000
  return Math.round(parsed)
}
const localIso = (epoch: number | null): string | null => epoch === null ? null : new Date(epoch * 1000 + ZONE_OFFSET_MS).toISOString().slice(0, 19)
const localDate = (epoch: number | null): string | null => localIso(epoch)?.slice(0, 10) ?? null
const valid = (value: number | null, low: number, high: number): value is number => value !== null && value >= low && value <= high
const round = (value: number, digits: number) => Number(value.toFixed(digits))

function parseJson(value: string): RawValue | null {
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as RawValue : null
  } catch {
    return null
  }
}

function findCoreFiles(files: File[]) {
  const found: Partial<Record<RequiredFileKind, File>> = {}
  const duplicates: string[] = []
  for (const [kind, suffix] of Object.entries(REQUIRED_FILES) as [RequiredFileKind, string][]) {
    const matches = files.filter((file) => file.name.endsWith(suffix))
    if (matches.length === 1) found[kind] = matches[0]
    if (matches.length > 1) duplicates.push(suffix)
  }
  if (duplicates.length) throw new Error('检测到多份小米导出数据，请一次只选择一个账户的导出文件夹。')
  const missing = (Object.keys(REQUIRED_FILES) as RequiredFileKind[]).filter((kind) => !found[kind])
  if (missing.length) {
    const names = missing.map((kind) => REQUIRED_FILES[kind]).join('、')
    throw new Error(`缺少核心 CSV：${names}。请选择完整导出文件夹，或同时选择这三份文件。`)
  }
  return found as Record<RequiredFileKind, File>
}

async function scanCsv(
  file: File,
  label: string,
  onRow: (row: CsvRow) => void,
  onBytes: (bytes: number) => void,
): Promise<number> {
  let rows = 0
  return new Promise((resolve, reject) => {
    Papa.parse<CsvRow>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      chunkSize: 4 * 1024 * 1024,
      chunk: (results, parser) => {
        try {
          for (const row of results.data) {
            rows += 1
            onRow(row)
          }
          const fatal = results.errors.find((error) => error.code === 'MissingQuotes')
          if (fatal) throw new Error(`${file.name} 存在未闭合的引号，无法可靠解析。`)
          onBytes(Math.min(file.size, results.meta.cursor))
        } catch (error) {
          parser.abort()
          reject(error)
        }
      },
      complete: () => {
        onBytes(file.size)
        resolve(rows)
      },
      error: (error) => reject(new Error(`${label}读取失败：${error.message}`)),
    })
  })
}

const STAGE_BY_STATE: Record<number, SleepStage> = { 2: 'light', 3: 'deep', 4: 'rem', 5: 'awake' }

function parseStages(value: RawValue): SleepStageInterval[] {
  if (!Array.isArray(value.items)) return []
  const stages: SleepStageInterval[] = []
  for (const raw of value.items) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as RawValue
    const stage = STAGE_BY_STATE[Number(item.state)]
    const startEpoch = epochValue(item.start_time)
    const endEpoch = epochValue(item.end_time)
    const startTime = localIso(startEpoch)
    const endTime = localIso(endEpoch)
    if (!stage || !startTime || !endTime || !startEpoch || !endEpoch || endEpoch <= startEpoch) continue
    stages.push({ stage, startTime, endTime })
  }
  return stages.sort((a, b) => a.startTime.localeCompare(b.startTime))
}

function stageCount(stages: SleepStageInterval[], stage: SleepStage): number | null {
  return stages.length ? stages.filter((item) => item.stage === stage).length : null
}

function stageMinutes(stages: SleepStageInterval[], stage: SleepStage): number | null {
  if (!stages.length) return null
  return Math.round(stages.filter((item) => item.stage === stage).reduce((total, item) => {
    return total + (new Date(item.endTime).getTime() - new Date(item.startTime).getTime()) / 60000
  }, 0))
}

function toSleepSegment(value: RawValue, sourceKey: string, dailyDate: string | null): RawSleepSegment | null {
  const bedEpoch = epochValue(value.bedtime)
  const wakeEpoch = epochValue(value.wake_up_time)
  const bedtime = localIso(bedEpoch)
  const wakeTime = localIso(wakeEpoch)
  if (bedEpoch === null || wakeEpoch === null || !bedtime || !wakeTime || wakeEpoch <= bedEpoch) return null
  const stages = parseStages(value)
  const durationMin = integerValue(value.duration) ?? Math.round((wakeEpoch - bedEpoch) / 60)
  return {
    bedEpoch,
    wakeEpoch,
    bedtime,
    wakeTime,
    durationMin,
    deepMin: integerValue(value.sleep_deep_duration) ?? stageMinutes(stages, 'deep'),
    lightMin: integerValue(value.sleep_light_duration) ?? stageMinutes(stages, 'light'),
    remMin: integerValue(value.sleep_rem_duration) ?? stageMinutes(stages, 'rem'),
    awakeMin: integerValue(value.sleep_awake_duration) ?? stageMinutes(stages, 'awake'),
    deepCount: stageCount(stages, 'deep'),
    lightCount: stageCount(stages, 'light'),
    remCount: stageCount(stages, 'rem'),
    awakeCount: integerValue(value.awake_count) ?? stageCount(stages, 'awake'),
    stages,
    dailyDate,
    sourceKey,
  }
}

function publicSegment(segment: RawSleepSegment, isMain: boolean): SleepSegment {
  return {
    id: `segment_${segment.bedEpoch}_${segment.wakeEpoch}`,
    bedtime: segment.bedtime,
    wakeTime: segment.wakeTime,
    durationMin: segment.durationMin,
    deepMin: segment.deepMin,
    lightMin: segment.lightMin,
    remMin: segment.remMin,
    awakeMin: segment.awakeMin,
    deepCount: segment.deepCount,
    lightCount: segment.lightCount,
    remCount: segment.remCount,
    awakeCount: segment.awakeCount,
    isMain,
    stages: segment.stages,
  }
}

function buildRuns(rawRuns: RawValue[]): RunRecord[] {
  const records: RunRecord[] = []
  for (const value of rawRuns) {
    const startEpoch = epochValue(value.start_time)
    const endEpoch = epochValue(value.end_time)
    const startTime = localIso(startEpoch)
    if (startEpoch === null || !startTime) continue
    const duration = integerValue(value.duration)
    const distance = numberValue(value.distance)
    const steps = integerValue(value.steps)
    const hr = numberValue(value.avg_hrm)
    const directCadence = numberValue(value.avg_cadence)
    const directStride = numberValue(value.avg_stride)
    const directPace = numberValue(value.avg_pace)
    const derivedCadence = steps && duration && duration > 0 ? steps * 60 / duration : null
    const derivedStride = distance !== null && steps && steps > 0 ? distance / steps : null
    const derivedPace = duration && distance && distance > 0 ? duration / (distance / 1000) : null
    const cadenceEstimated = !valid(directCadence, 60, 240) && valid(derivedCadence, 60, 240)
    const cadence = valid(directCadence, 60, 240) ? directCadence : valid(derivedCadence, 60, 240) ? derivedCadence : null
    const normalizedStride = directStride === null ? null : directStride > 10 ? directStride / 100 : directStride
    const strideEstimated = !valid(normalizedStride, 0.2, 3) && valid(derivedStride, 0.2, 3)
    const stride = valid(normalizedStride, 0.2, 3) ? normalizedStride : valid(derivedStride, 0.2, 3) ? derivedStride : null
    const pace = directPace !== null && directPace > 0 ? directPace : derivedPace
    const flags: string[] = []
    if (!valid(hr, 30, 230)) flags.push('平均心率缺失')
    if (cadence === null) flags.push('平均步频待核对')
    if (stride === null) flags.push('距离或步数异常')
    if (duration === null) flags.push('用时缺失')
    if (distance === null) flags.push('距离缺失')
    if (duration !== null && duration < 60) flags.push('用时不足 1 分钟')
    if (duration !== null && endEpoch !== null && Math.abs(duration - (endEpoch - startEpoch)) > 300) flags.push('用时与起止时间差异较大')
    records.push({
      id: `run_${startEpoch}`,
      date: startTime.slice(0, 10),
      startTime,
      endTime: localIso(endEpoch),
      distanceKm: distance === null ? 0 : round(distance / 1000, 3),
      durationSec: duration ?? 0,
      steps,
      avgHr: valid(hr, 30, 230) ? Math.round(hr) : null,
      avgCadence: cadence === null ? null : round(cadence, 1),
      cadenceEstimated,
      avgStrideM: stride === null ? null : round(stride, 2),
      strideEstimated,
      avgPaceSecKm: pace !== null && pace > 0 ? Math.round(pace) : null,
      source: '小米运动健康',
      origin: 'device',
      flags,
      note: '',
      updatedAt: null,
    })
  }
  return Array.from(new Map(records.map((record) => [record.id, record])).values()).sort((a, b) => b.startTime.localeCompare(a.startTime))
}

function buildSleepDays(segments: Map<string, RawSleepSegment>, summaries: Map<string, RawValue>): SleepRecord[] {
  const byDate = new Map<string, RawSleepSegment[]>()
  for (const segment of segments.values()) {
    const date = segment.dailyDate ?? segment.wakeTime.slice(0, 10)
    const list = byDate.get(date) ?? []
    list.push(segment)
    byDate.set(date, list)
  }
  const records: SleepRecord[] = []
  for (const [date, daySegments] of byDate) {
    const nightCandidates = daySegments.filter((segment) => {
      const hour = Number(segment.bedtime.slice(11, 13))
      return hour >= 17 || hour < 12
    })
    const main = [...(nightCandidates.length ? nightCandidates : daySegments)].sort((a, b) => (b.durationMin ?? 0) - (a.durationMin ?? 0))[0]
    const summary = summaries.get(date) ?? {}
    const bedHour = Number(main.bedtime.slice(11, 13))
    const bedMinute = Number(main.bedtime.slice(14, 16))
    const late = nightCandidates.length ? bedHour < 12 || bedHour > 23 || (bedHour === 23 && bedMinute > 30) : null
    const flags: string[] = []
    if (daySegments.length > 1) flags.push(`当天 ${daySegments.length} 段睡眠`)
    if (!nightCandidates.length) flags.push('仅白天或短时记录')
    if (main.remMin === null) flags.push('快速眼动未记录')
    if (main.awakeCount === null) flags.push('清醒次数未记录')
    if (!summaries.has(date)) flags.push('原始分段补充')
    const sorted = [...daySegments].sort((a, b) => a.bedEpoch - b.bedEpoch)
    records.push({
      id: `sleep_${date}`,
      date,
      bedtime: main.bedtime,
      wakeTime: main.wakeTime,
      durationMin: main.durationMin,
      totalDurationMin: integerValue(summary.total_duration) ?? daySegments.reduce((total, item) => total + (item.durationMin ?? 0), 0),
      deepMin: main.deepMin,
      lightMin: main.lightMin,
      remMin: main.remMin,
      awakeMin: main.awakeMin,
      deepCount: main.deepCount,
      lightCount: main.lightCount,
      remCount: main.remCount,
      awakeCount: main.awakeCount,
      score: integerValue(summary.sleep_score),
      late,
      segmentCount: daySegments.length,
      sleepSegments: sorted.map((segment) => publicSegment(segment, segment === main)),
      actualOutOfBed: null,
      energy: null,
      source: '小米运动健康',
      origin: 'device',
      flags,
      note: '',
      updatedAt: null,
    })
  }
  for (const [date, summary] of summaries) {
    if (byDate.has(date)) continue
    const duration = integerValue(summary.total_duration)
    records.push({
      id: `sleep_${date}`,
      date,
      bedtime: null,
      wakeTime: null,
      durationMin: duration,
      totalDurationMin: duration,
      deepMin: integerValue(summary.sleep_deep_duration),
      lightMin: integerValue(summary.sleep_light_duration),
      remMin: integerValue(summary.sleep_rem_duration),
      awakeMin: integerValue(summary.sleep_awake_duration),
      deepCount: null,
      lightCount: null,
      remCount: null,
      awakeCount: null,
      score: integerValue(summary.sleep_score),
      late: null,
      segmentCount: 0,
      sleepSegments: [],
      actualOutOfBed: null,
      energy: null,
      source: '小米运动健康',
      origin: 'device',
      flags: ['每日汇总无分段明细'],
      note: '',
      updatedAt: null,
    })
  }
  return records.sort((a, b) => b.date.localeCompare(a.date))
}

export async function parseMiFitnessFiles(
  fileList: FileList | File[],
  onProgress?: (progress: MiFitnessProgress) => void,
): Promise<MiFitnessImportResult> {
  const files = Array.from(fileList)
  const core = findCoreFiles(files)
  const rawRuns: RawValue[] = []
  const summaries = new Map<string, RawValue>()
  const summaryUpdates = new Map<string, number>()
  const segments = new Map<string, RawSleepSegment>()
  const accountIds = new Set<string>()
  const warnings: string[] = []
  let malformed = 0
  let rowsScanned = 0
  let completedBytes = 0
  const totalBytes = Object.values(core).reduce((total, file) => total + file.size, 0)
  const labels: Record<RequiredFileKind, string> = { sport: '跑步记录', aggregated: '每日睡眠汇总', fitness: '睡眠分段与阶段明细' }

  async function scan(kind: RequiredFileKind, onRow: (row: CsvRow) => void) {
    const file = core[kind]
    const rows = await scanCsv(file, labels[kind], onRow, (bytes) => {
      onProgress?.({
        percent: Math.min(99, Math.round((completedBytes + bytes) / totalBytes * 100)),
        label: `正在扫描${labels[kind]}`,
        rowsScanned,
      })
    })
    rowsScanned += rows
    completedBytes += file.size
  }

  await scan('sport', (row) => {
    if (row.Category !== 'running') return
    const value = parseJson(row.Value)
    if (!value) { malformed += 1; return }
    rawRuns.push(value)
    if (row.Uid) accountIds.add(row.Uid)
  })

  await scan('aggregated', (row) => {
    if (row.Tag !== 'daily_report' || row.Key !== 'sleep') return
    const value = parseJson(row.Value)
    const date = localDate(epochValue(row.Time))
    if (!value || !date) { malformed += 1; return }
    const updated = integerValue(row.UpdateTime) ?? 0
    if (updated >= (summaryUpdates.get(date) ?? -1)) {
      summaries.set(date, value)
      summaryUpdates.set(date, updated)
    }
    if (row.Uid) accountIds.add(row.Uid)
  })

  for (const [date, summary] of summaries) {
    if (!Array.isArray(summary.segment_details)) continue
    for (const raw of summary.segment_details) {
      if (!raw || typeof raw !== 'object') continue
      const segment = toSleepSegment(raw as RawValue, 'daily_report', date)
      if (!segment) continue
      const key = `${segment.bedEpoch}_${segment.wakeEpoch}`
      const existing = segments.get(key)
      if (existing) {
        existing.dailyDate = date
        for (const field of ['durationMin', 'deepMin', 'lightMin', 'remMin', 'awakeMin', 'awakeCount'] as const) {
          if (existing[field] === null) existing[field] = segment[field]
        }
        if (!existing.stages.length) existing.stages = segment.stages
      } else segments.set(key, segment)
    }
  }

  await scan('fitness', (row) => {
    if (row.Key !== 'sleep' && row.Key !== 'watch_night_sleep') return
    const value = parseJson(row.Value)
    if (!value) { malformed += 1; return }
    const segment = toSleepSegment(value, row.Key, null)
    if (!segment) return
    const key = `${segment.bedEpoch}_${segment.wakeEpoch}`
    const existing = segments.get(key)
    if (existing) {
      const dailyDate = existing.dailyDate
      Object.assign(existing, segment, { dailyDate })
    } else segments.set(key, segment)
    if (row.Uid) accountIds.add(row.Uid)
  })

  // 每日汇总中的分段可能已经关联日期，最后再回填一次关联关系。
  for (const [date, summary] of summaries) {
    if (!Array.isArray(summary.segment_details)) continue
    for (const raw of summary.segment_details) {
      if (!raw || typeof raw !== 'object') continue
      const item = raw as RawValue
      const bed = epochValue(item.bedtime), wake = epochValue(item.wake_up_time)
      const existing = bed && wake ? segments.get(`${bed}_${wake}`) : null
      if (existing) existing.dailyDate = date
    }
  }

  const runs = buildRuns(rawRuns)
  const sleepDays = buildSleepDays(segments, summaries)
  if (!runs.length && !sleepDays.length) throw new Error('核心 CSV 中没有识别到跑步或睡眠记录，请确认文件来自小米运动健康导出。')
  if (malformed) warnings.push(`${malformed} 行相关记录 JSON 无法解析，已跳过；其余有效记录不受影响。`)
  if (accountIds.size > 1) warnings.push('文件中检测到多个 UID，请确认它们属于同一次导出。')
  const sleepSegmentCount = sleepDays.reduce((total, day) => total + day.segmentCount, 0)
  onProgress?.({ percent: 100, label: '解析完成', rowsScanned })
  return {
    data: {
      metadata: {
        version: 2,
        generatedAt: new Date().toISOString(),
        timezone: TIMEZONE,
        lateThreshold: '23:30',
        runCount: runs.length,
        sleepDayCount: sleepDays.length,
        sleepSegmentCount,
      },
      runs,
      sleepDays,
    },
    accountId: accountIds.size === 1 ? Array.from(accountIds)[0] : null,
    fileNames: Object.values(core).map((file) => file.name),
    rowsScanned,
    warnings,
  }
}

function mergeRecord<T extends RunRecord | SleepRecord>(existing: T, incoming: T): T {
  if (existing.origin === 'device') {
    return {
      ...incoming,
      note: existing.note,
      updatedAt: existing.updatedAt,
      ...('energy' in existing ? { energy: existing.energy, actualOutOfBed: existing.actualOutOfBed } : {}),
    }
  }
  const merged = { ...incoming, ...existing }
  if ('deepCount' in existing && 'deepCount' in incoming) {
    const oldSleep = existing as SleepRecord, newSleep = incoming as SleepRecord
    Object.assign(merged, {
      sleepSegments: oldSleep.sleepSegments ?? newSleep.sleepSegments,
      deepCount: oldSleep.deepCount ?? newSleep.deepCount,
      lightCount: oldSleep.lightCount ?? newSleep.lightCount,
      remCount: oldSleep.remCount ?? newSleep.remCount,
      awakeCount: oldSleep.awakeCount ?? newSleep.awakeCount,
    })
  }
  return merged
}

export function mergeHealthData(current: HealthData, incoming: HealthData): HealthData {
  function mergeList<T extends RunRecord | SleepRecord>(existing: T[], imported: T[]): T[] {
    const oldById = new Map(existing.map((record) => [record.id, record]))
    const importedIds = new Set(imported.map((record) => record.id))
    const merged = imported.map((record) => oldById.has(record.id) ? mergeRecord(oldById.get(record.id)!, record) : record)
    merged.push(...existing.filter((record) => !importedIds.has(record.id)))
    return merged.sort((a, b) => b.date.localeCompare(a.date))
  }
  return {
    metadata: incoming.metadata ?? current.metadata,
    runs: mergeList(current.runs, incoming.runs),
    sleepDays: mergeList(current.sleepDays, incoming.sleepDays),
  }
}
