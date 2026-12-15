export type RecordOrigin = 'device' | 'manual' | 'edited'

export interface RunRecord {
  id: string
  date: string
  startTime: string
  endTime: string | null
  distanceKm: number
  durationSec: number
  steps: number | null
  avgHr: number | null
  avgCadence: number | null
  cadenceEstimated: boolean
  avgStrideM: number | null
  strideEstimated: boolean
  avgPaceSecKm: number | null
  source: string
  origin: RecordOrigin
  flags: string[]
  note: string
  updatedAt: string | null
}

export type SleepStage = 'deep' | 'light' | 'rem' | 'awake'

export interface SleepStageInterval {
  stage: SleepStage
  startTime: string
  endTime: string
}

export interface SleepSegment {
  id: string
  bedtime: string
  wakeTime: string
  durationMin: number | null
  deepMin: number | null
  lightMin: number | null
  remMin: number | null
  awakeMin: number | null
  deepCount: number | null
  lightCount: number | null
  remCount: number | null
  awakeCount: number | null
  isMain: boolean
  stages: SleepStageInterval[]
}

export interface SleepRecord {
  id: string
  date: string
  bedtime: string | null
  wakeTime: string | null
  durationMin: number | null
  totalDurationMin: number | null
  deepMin: number | null
  lightMin: number | null
  remMin: number | null
  awakeMin: number | null
  deepCount: number | null
  lightCount: number | null
  remCount: number | null
  awakeCount: number | null
  score: number | null
  late: boolean | null
  segmentCount: number
  sleepSegments?: SleepSegment[]
  actualOutOfBed: string | null
  energy: number | null
  source: string
  origin: RecordOrigin
  flags: string[]
  note: string
  updatedAt: string | null
}

export interface HealthMetadata {
  version: number
  generatedAt: string
  timezone: string
  lateThreshold: string
  runCount: number
  sleepDayCount: number
  sleepSegmentCount: number
}

export interface HealthData {
  metadata?: HealthMetadata
  runs: RunRecord[]
  sleepDays: SleepRecord[]
}

export type PageKey = 'running' | 'sleep' | 'data'
