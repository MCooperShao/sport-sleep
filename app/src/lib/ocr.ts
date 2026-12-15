import type { RunRecord, SleepRecord } from '@/types/health'

export type ScreenshotKind = 'run' | 'sleep'
export type OcrDraft = RunRecord | SleepRecord

export interface OcrResult {
  draft: OcrDraft
  rawText: string
  numericText: Record<string, string>
}

interface CropBox {
  left: number
  top: number
  right: number
  bottom: number
}

type CropSpecs = Record<string, CropBox>

const runCrops: CropSpecs = {
  distance: { left: 0.035, top: 0.105, right: 0.42, bottom: 0.205 },
  dateTime: { left: 0.58, top: 0.15, right: 0.96, bottom: 0.225 },
  duration: { left: 0.04, top: 0.225, right: 0.34, bottom: 0.30 },
  pace: { left: 0.04, top: 0.295, right: 0.32, bottom: 0.39 },
  heartRate: { left: 0.35, top: 0.295, right: 0.64, bottom: 0.39 },
  steps: { left: 0.64, top: 0.295, right: 0.90, bottom: 0.39 },
}

const sleepCrops: CropSpecs = {
  score: { left: 0.72, top: 0.205, right: 0.94, bottom: 0.26 },
  bedtime: { left: 0.33, top: 0.285, right: 0.54, bottom: 0.34 },
  awakeCount: { left: 0.07, top: 0.38, right: 0.145, bottom: 0.415 },
  wakeTime: { left: 0.80, top: 0.916, right: 0.95, bottom: 0.943 },
}

const sleepOverviewCrops: CropSpecs = {
  overviewBedtime: { left: 0.055, top: 0.515, right: 0.28, bottom: 0.57 },
  overviewWakeTime: { left: 0.75, top: 0.515, right: 0.96, bottom: 0.57 },
  topBedtime: { left: 0.04, top: 0.19, right: 0.34, bottom: 0.28 },
  topWakeTime: { left: 0.70, top: 0.19, right: 0.97, bottom: 0.28 },
}

const sleepStageCrops: CropSpecs = {
  awakeRow: { left: 0.055, top: 0.39, right: 0.94, bottom: 0.45 },
  remRow: { left: 0.055, top: 0.50, right: 0.94, bottom: 0.56 },
  lightRow: { left: 0.055, top: 0.61, right: 0.94, bottom: 0.68 },
  deepRow: { left: 0.055, top: 0.73, right: 0.94, bottom: 0.80 },
}

function localAsset(path: string): string {
  return `${import.meta.env.BASE_URL}ocr/${path}`
}

async function createLocalWorker(language: 'chi_sim' | 'eng', onProgress: (value: number, status: string) => void, base: number, span: number) {
  const { createWorker, OEM } = await import('tesseract.js')
  return createWorker(language, OEM.LSTM_ONLY, {
    workerPath: localAsset('worker.min.js'),
    corePath: localAsset('core'),
    langPath: localAsset('lang'),
    gzip: true,
    cacheMethod: 'none',
    logger: (message) => {
      if (message.status === 'recognizing text') onProgress(base + message.progress * span, '正在识别截图文字')
    },
  })
}

async function loadImage(file: File): Promise<{ image: HTMLImageElement; url: string }> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return { image, url }
  } catch (reason) {
    URL.revokeObjectURL(url)
    throw reason
  }
}

function cropAndEnhance(image: HTMLImageElement, box: CropBox): HTMLCanvasElement {
  const sourceX = Math.round(image.naturalWidth * box.left)
  const sourceY = Math.round(image.naturalHeight * box.top)
  const sourceWidth = Math.round(image.naturalWidth * (box.right - box.left))
  const sourceHeight = Math.round(image.naturalHeight * (box.bottom - box.top))
  const scale = 4
  const canvas = document.createElement('canvas')
  canvas.width = sourceWidth * scale
  canvas.height = sourceHeight * scale
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('当前浏览器无法处理截图。')
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
  const gray = new Uint8Array(pixels.data.length / 4)
  let min = 255
  let max = 0
  for (let index = 0, target = 0; index < pixels.data.length; index += 4, target += 1) {
    const value = Math.round(pixels.data[index] * 0.299 + pixels.data[index + 1] * 0.587 + pixels.data[index + 2] * 0.114)
    gray[target] = value
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  const range = Math.max(1, max - min)
  for (let index = 0, target = 0; index < pixels.data.length; index += 4, target += 1) {
    const value = Math.round((gray[target] - min) * 255 / range)
    pixels.data[index] = value
    pixels.data[index + 1] = value
    pixels.data[index + 2] = value
  }
  context.putImageData(pixels, 0, 0)
  return canvas
}

function firstNumber(text: string): number | null {
  const match = text.replaceAll(' ', '').match(/\d+(?:\.\d+)?/)
  if (!match) return null
  const value = Number(match[0])
  return Number.isFinite(value) ? value : null
}

function distanceKilometers(text: string): number | null {
  const normalized = text.replaceAll(' ', '')
  const decimal = normalized.match(/\d{1,3}\.\d{1,3}/)
  return firstNumber(decimal?.[0] ?? normalized)
}

function heartRateNumber(text: string): number | null {
  const match = text.replaceAll(' ', '').match(/\d{2,3}/)
  return match ? Number(match[0]) : null
}

function normalizedTime(text: string): string | null {
  const normalized = text
    .replaceAll(/[UuOo]/g, '0')
    .replaceAll(/\s/g, '')
    .replaceAll(/[：/\\；;]/g, ':')
    .replaceAll(/:+/g, ':')
  const match = normalized.match(/([01]?\d|2[0-3]):([0-5]\d)/)
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : null
}

function durationSeconds(text: string): number | null {
  const match = text.replaceAll(' ', '').match(/(\d{1,2}):([0-5]\d):([0-5]\d)/)
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null
}

function paceSeconds(text: string): number | null {
  const lines = text.split(/\r?\n/).map((line) => line.replaceAll(' ', '')).filter(Boolean)
  const normalized = lines.find((line) => /['"]/.test(line) && /\d/.test(line)) ?? lines.at(-1) ?? ''
  const separated = normalized.match(/(\d{1,2})\D+([0-5]\d)/)
  if (separated) return Number(separated[1]) * 60 + Number(separated[2])
  const digits = normalized.replaceAll(/\D/g, '')
  if (digits.length === 3 || digits.length === 4) {
    const minutes = Number(digits.slice(0, -2))
    const seconds = Number(digits.slice(-2))
    if (seconds < 60) return minutes * 60 + seconds
  }
  return null
}

function sleepDate(text: string): string {
  const match = text.match(/(20\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
  return match ? `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}` : ''
}

function runDateTime(text: string): { date: string; time: string } {
  const match = text.match(/(20\d{2})\s*[/年-]\s*(\d{1,2})\s*[/月-]\s*(\d{1,2})\s*日?\s*((?:上|下)\s*午)?\s*(\d{1,2})\s*[:：]\s*(\d{2})/)
  if (!match) return { date: '', time: '' }
  let hour = Number(match[5])
  const period = match[4]?.replaceAll(/\s/g, '')
  if (period === '下午' && hour < 12) hour += 12
  if (period === '上午' && hour === 12) hour = 0
  return {
    date: `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`,
    time: `${String(hour).padStart(2, '0')}:${match[6]}`,
  }
}

function sleepDuration(text: string): number | null {
  const match = text.match(/(\d+)\s*小?\s*时\s*(\d+)\s*分(?:\s*钟)?/)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

function validNumber(value: number | null, min: number, max: number): number | null {
  return value !== null && value >= min && value <= max ? value : null
}

function createRunDraft(dateTime: { date: string; time: string }, numeric: Record<string, string>): RunRecord {
  const distanceKm = validNumber(distanceKilometers(numeric.distance ?? ''), 0.001, 500) ?? 0
  const durationSec = validNumber(durationSeconds(numeric.duration ?? ''), 1, 86400) ?? 0
  const steps = validNumber(firstNumber(numeric.steps ?? ''), 1, 1000000)
  const avgHr = validNumber(heartRateNumber(numeric.heartRate ?? ''), 30, 230)
  const parsedPace = validNumber(paceSeconds(numeric.pace ?? ''), 60, 3600)
  return {
    id: 'screenshot_run_draft',
    date: dateTime.date,
    startTime: dateTime.date && dateTime.time ? `${dateTime.date}T${dateTime.time}:00` : '',
    endTime: null,
    distanceKm,
    durationSec,
    steps: steps === null ? null : Math.round(steps),
    avgHr: avgHr === null ? null : Math.round(avgHr),
    avgCadence: null,
    cadenceEstimated: false,
    avgStrideM: null,
    strideEstimated: false,
    avgPaceSecKm: parsedPace,
    source: '小米截图本地识别',
    origin: 'manual',
    flags: [],
    note: '',
    updatedAt: null,
  }
}

function cropTexts(numeric: Record<string, string>, name: string): string[] {
  return Object.entries(numeric)
    .filter(([key]) => key === name || key.endsWith(`.${name}`))
    .map(([, value]) => value)
}

function stageMinutes(text: string): number | null {
  const hours = text.match(/(\d+)\s*(?:小\s*时|[^\d\s]{0,2}\s*时)\s*(\d+)\s*分(?:\s*钟)?/)
  if (hours) return Number(hours[1]) * 60 + Number(hours[2])
  const minutes = text.match(/(\d+)\s*分(?:\s*钟)?/)
  return minutes ? Number(minutes[1]) : null
}

function stageCount(text: string): number | null {
  const match = text.match(/(\d+)\s*次/)
  return match ? Number(match[1]) : null
}

function labeledNumber(rawText: string, numeric: Record<string, string>, cropName: string, label: RegExp, parse: (text: string) => number | null): number | null {
  const lines = rawText.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    if (!label.test(lines[index])) continue
    const direct = parse(lines[index])
    if (direct !== null) return direct
    const following = index + 1 < lines.length ? parse(lines[index + 1]) : null
    if (following !== null) return following
  }
  for (const candidate of cropTexts(numeric, cropName)) {
    if (!label.test(candidate)) continue
    const value = parse(candidate)
    if (value !== null) return value
  }
  return null
}

function overviewTime(rawText: string, numeric: Record<string, string>, cropName: string, legacyName: string, position: 0 | 1): string | null {
  const alternateCrop = position === 0 ? 'topBedtime' : 'topWakeTime'
  for (const candidate of [...cropTexts(numeric, cropName), ...cropTexts(numeric, alternateCrop)]) {
    const value = normalizedTime(candidate)
    if (value) return value
  }
  const legacy = normalizedTime(numeric[legacyName] ?? '')
  if (legacy) return legacy
  const timeline = rawText.match(/(([01]?\d|2[0-3])\s*[:：]\s*[0-5]\d)\s+(([01]?\d|2[0-3])\s*[:：]\s*[0-5]\d)/)
  return timeline ? normalizedTime(position === 0 ? timeline[1] : timeline[3]) : null
}

function createSleepDraft(date: string, rawText: string, numeric: Record<string, string>): SleepRecord {
  const durationMin = validNumber(sleepDuration(rawText), 1, 1440)
  const score = validNumber(firstNumber(numeric.score ?? ''), 0, 100)
  const croppedAwakeCount = labeledNumber(rawText, numeric, 'awakeRow', /清\s*醒/, stageCount)
  const awakeCount = validNumber(croppedAwakeCount ?? firstNumber(numeric.awakeCount ?? ''), 0, 100)
  const bedtime = overviewTime(rawText, numeric, 'overviewBedtime', 'bedtime', 0)
  const wakeTime = overviewTime(rawText, numeric, 'overviewWakeTime', 'wakeTime', 1)
  const deepMin = validNumber(labeledNumber(rawText, numeric, 'deepRow', /深\s*睡/, stageMinutes), 0, 1440)
  const remMin = validNumber(labeledNumber(rawText, numeric, 'remRow', /快\s*速\s*眼\s*动/, stageMinutes), 0, 1440)
  const parsedLightMin = validNumber(labeledNumber(rawText, numeric, 'lightRow', /浅\s*睡/, stageMinutes), 0, 1440)
  const remainingLightMin = durationMin !== null && deepMin !== null && remMin !== null ? durationMin - deepMin - remMin : null
  const lightFromTotal = remainingLightMin !== null && remainingLightMin >= 0 && parsedLightMin !== remainingLightMin
  const lightMin = lightFromTotal ? remainingLightMin : parsedLightMin
  const awakeMin = validNumber(labeledNumber(rawText, numeric, 'awakeRow', /清\s*醒/, stageMinutes), 0, 1440)
  let bedtimeDate = date
  if (date && bedtime && bedtime >= '12:00') {
    const [year, month, day] = date.split('-').map(Number)
    bedtimeDate = new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10)
  }
  return {
    id: 'screenshot_sleep_draft',
    date,
    bedtime: bedtimeDate && bedtime ? `${bedtimeDate}T${bedtime}:00` : null,
    wakeTime: date && wakeTime ? `${date}T${wakeTime}:00` : null,
    durationMin,
    totalDurationMin: durationMin,
    deepMin,
    lightMin,
    remMin,
    awakeMin,
    deepCount: null,
    lightCount: null,
    remCount: null,
    awakeCount: awakeCount === null ? null : Math.round(awakeCount),
    score: score === null ? null : Math.round(score),
    late: null,
    segmentCount: 1,
    sleepSegments: [],
    actualOutOfBed: null,
    energy: null,
    source: '小米截图本地识别',
    origin: 'manual',
    flags: lightFromTotal ? ['浅睡时长按总睡眠核算'] : [],
    note: '',
    updatedAt: null,
  }
}

export async function recognizeScreenshot(input: File | File[], kind: ScreenshotKind, onProgress: (value: number, status: string) => void): Promise<OcrResult> {
  const files = Array.isArray(input) ? input : [input]
  if (files.length === 0 || (kind === 'sleep' && files.length > 2)) throw new Error('睡眠截图请选择 1～2 张。')
  const loaded = await Promise.all(files.map(loadImage))
  let worker: Awaited<ReturnType<typeof createLocalWorker>> | null = null
  try {
    onProgress(2, '加载本地中文识别模型')
    worker = await createLocalWorker('chi_sim', onProgress, 8, 32)
    const rawParts: string[] = []
    const numericText: Record<string, string> = {}
    const { PSM } = await import('tesseract.js')
    for (let index = 0; index < files.length; index += 1) {
      onProgress(12 + index * 10, `正在识别第 ${index + 1}／${files.length} 张截图`)
      const fullResult = await worker.recognize(files[index])
      rawParts.push(fullResult.data.text)
      if (kind === 'run') {
        onProgress(40, '正在单独核对跑步日期与时间')
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
        const dateResult = await worker.recognize(cropAndEnhance(loaded[index].image, runCrops.dateTime))
        numericText.dateTime = dateResult.data.text.trim()
      }
    }
    const rawText = rawParts.map((text, index) => `【截图 ${index + 1}】\n${text}`).join('\n\n')
    const newSleepLayout = kind === 'sleep' && rawParts.some((text) => /全\s*天\s*睡\s*眠|睡\s*眠\s*详\s*情|睡\s*眠\s*结\s*构/.test(text))
    if (newSleepLayout) {
      const entries = Object.entries({ ...sleepOverviewCrops, ...sleepStageCrops })
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, tessedit_char_whitelist: '' })
      for (let imageIndex = 0; imageIndex < loaded.length; imageIndex += 1) {
        for (let cropIndex = 0; cropIndex < entries.length; cropIndex += 1) {
          const [name, box] = entries[cropIndex]
          onProgress(38 + (imageIndex * entries.length + cropIndex) / (loaded.length * entries.length) * 35, `正在核对第 ${imageIndex + 1} 张截图的睡眠详情`)
          const result = await worker.recognize(cropAndEnhance(loaded[imageIndex].image, box))
          numericText[`图${imageIndex + 1}.${name}`] = result.data.text.trim()
        }
      }
    }
    await worker.terminate()
    worker = null

    const legacySleep = kind === 'sleep' && !newSleepLayout
    const recognitions: { key: string; box: CropBox; imageIndex: number; sparse: boolean; whitelist: string }[] = []
    if (kind === 'run' || legacySleep) {
      const specs = kind === 'run' ? runCrops : sleepCrops
      Object.entries(specs).filter(([name]) => name !== 'dateTime').forEach(([name, box]) => {
        recognitions.push({
          key: name,
          box,
          imageIndex: 0,
          sparse: kind === 'run' || name === 'awakeCount',
          whitelist: name === 'awakeCount' ? '0123456789' : '0123456789.:\'"',
        })
      })
    }
    if (recognitions.length > 0) {
      onProgress(73, '加载本地数字识别模型')
      worker = await createLocalWorker('eng', onProgress, 76, 20)
      for (let index = 0; index < recognitions.length; index += 1) {
        const item = recognitions[index]
        await worker.setParameters({
          tessedit_pageseg_mode: item.sparse ? PSM.SPARSE_TEXT : PSM.SINGLE_LINE,
          tessedit_char_whitelist: item.whitelist,
        })
        onProgress(76 + index / recognitions.length * 20, `正在核对第 ${index + 1}／${recognitions.length} 组数字`)
        const result = await worker.recognize(cropAndEnhance(loaded[item.imageIndex].image, item.box))
        numericText[item.key] = result.data.text.trim()
      }
    }
    const draft = kind === 'run'
      ? createRunDraft(runDateTime(`${rawText}\n${numericText.dateTime ?? ''}`), numericText)
      : createSleepDraft(sleepDate(rawText), rawText, numericText)
    onProgress(100, '识别完成，请核对并补充')
    return { draft, rawText, numericText }
  } finally {
    if (worker) await worker.terminate()
    loaded.forEach(({ url }) => URL.revokeObjectURL(url))
  }
}
