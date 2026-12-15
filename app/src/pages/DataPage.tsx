import { useRef, useState } from 'react'
import { Cloud, Database, Download, FileJson, FileSpreadsheet, FolderUp, HardDrive, RefreshCw, ShieldCheck, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { parseHealthBackup, useHealth } from '@/hooks/useHealthData'
import { usePreferences } from '@/hooks/usePreferences'
import { downloadBlob, toCsv } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { StatCard } from '@/components/StatCard'
import { FolderImportDialog } from '@/components/FolderImportDialog'
import { mergeHealthData, type MiFitnessImportResult } from '@/lib/mifitness'
import type { HealthData } from '@/types/health'

const runColumns = ['id', 'date', 'startTime', 'endTime', 'distanceKm', 'durationSec', 'steps', 'avgHr', 'avgCadence', 'cadenceEstimated', 'avgStrideM', 'strideEstimated', 'avgPaceSecKm', 'source', 'origin', 'flags', 'note', 'updatedAt']
const sleepColumns = ['id', 'date', 'bedtime', 'wakeTime', 'durationMin', 'totalDurationMin', 'deepMin', 'lightMin', 'remMin', 'awakeMin', 'deepCount', 'lightCount', 'remCount', 'awakeCount', 'score', 'late', 'segmentCount', 'energy', 'source', 'origin', 'flags', 'note', 'updatedAt']

export function DataPage() {
  const { runs, sleepDays, metadata, lastSynced, syncStatus, syncError, pendingCount, syncNow, importData } = useHealth()
  const { preferences } = usePreferences()
  const fileInput = useRef<HTMLInputElement>(null)
  const [pendingImport, setPendingImport] = useState<HealthData | null>(null)
  const [importBusy, setImportBusy] = useState(false)
  const [folderOpen, setFolderOpen] = useState(false)
  const flaggedRuns = runs.filter((run) => run.flags.length > 0).length
  const estimatedRuns = runs.filter((run) => run.cadenceEstimated || run.strideEstimated).length
  const morningCount = sleepDays.filter((record) => record.energy !== null).length
  const syncing = syncStatus === 'syncing'
  const statusLabel = syncing ? '同步中' : syncStatus === 'synced' ? '已同步' : syncStatus === 'offline' ? '离线' : '待重试'

  function exportBackup() {
    downloadBlob(JSON.stringify({ metadata, runs, sleepDays }, null, 2), `节律健康备份_${new Date().toISOString().slice(0, 10)}.json`, 'application/json;charset=utf-8')
    toast.success('完整备份已导出')
  }
  async function readBackup(file: File | undefined) {
    if (!file) return
    try {
      const data = parseHealthBackup(await file.text())
      setPendingImport(data)
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : '备份读取失败')
    } finally {
      if (fileInput.current) fileInput.current.value = ''
    }
  }
  function exportCsv(kind: 'runs' | 'sleep') {
    if (kind === 'runs') downloadBlob(toCsv(runs as unknown as Record<string, unknown>[], runColumns), '跑步记录.csv', 'text/csv;charset=utf-8')
    else downloadBlob(toCsv(sleepDays as unknown as Record<string, unknown>[], sleepColumns), '睡眠每日记录.csv', 'text/csv;charset=utf-8')
    toast.success('当前数据已导出，包含手动修改')
  }
  async function replaceBackup(data: HealthData) {
    setImportBusy(true)
    try {
      await importData(data)
      toast.success('备份已上传到服务器，图表已更新')
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : '备份导入失败，现有记录未被本地清除')
    } finally {
      setImportBusy(false)
    }
  }
  async function importMiFitness(result: MiFitnessImportResult, mode: 'merge' | 'replace') {
    const incoming = result.data
    const data = mode === 'merge' ? mergeHealthData({ metadata: metadata ?? undefined, runs, sleepDays }, incoming) : incoming
    await importData(data, mode === 'replace')
    toast.success(mode === 'merge' ? `小米数据已合并：${incoming.runs.length} 次跑步、${incoming.sleepDays.length} 天睡眠` : '当前账户数据已替换为本次小米导出')
  }

  return (
    <div className="space-y-6">
      <div className="page-heading"><div><h1>数据管理</h1><p>维护、备份和恢复你的个人数据。所有导出都包含当前手动修改，而不是最初的导入快照。</p></div><Button onClick={exportBackup}><Download className="h-4 w-4" />导出完整备份</Button></div>
      <div className="stats-grid">
        <StatCard label="跑步记录" value={`${runs.length} 条`} detail={`${estimatedRuns} 条含估算指标`} icon={Database} />
        <StatCard label="睡眠每日记录" value={`${sleepDays.length} 天`} detail={`${morningCount} 天有晨间记录`} icon={HardDrive} />
        <StatCard label="跑步异常标记" value={`${flaggedRuns} 条`} detail="保留原值并允许继续修正" icon={ShieldCheck} />
        <StatCard label="云端状态" value={statusLabel} detail={pendingCount ? `${pendingCount} 条修改等待上传` : lastSynced ? `上次同步 ${new Date(lastSynced).toLocaleString('zh-CN')}` : '等待首次同步'} icon={Cloud} />
      </div>
      <section className="panel">
        <div className="panel-heading"><div><h2>手机与电脑同步</h2><p>本机负责即时显示和离线缓存，服务器负责跨设备保存</p></div><Cloud className="h-5 w-5 text-primary" /></div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm leading-6 text-muted-foreground">
            <p>页面每 20 秒检查一次更新，也会在联网和保存修改后立即同步。OCR 原始截图仍只在当前设备处理，默认不上传。</p>
            {syncError && <p className="mt-2 text-destructive" role="alert">{syncError}</p>}
          </div>
          <Button variant="outline" className="shrink-0" disabled={syncing} onClick={() => void syncNow()}><RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />{syncing ? '正在同步' : '立即同步'}</Button>
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>从完整小米导出更新</h2><p>可复用于其他账户的导出文件；先本地解析预览，确认后才入库</p></div><FolderUp className="h-5 w-5 text-primary" /></div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl text-sm leading-6 text-muted-foreground"><p>自动识别三份核心 CSV，生成跑步、每日睡眠、深睡／浅睡／快速眼动／清醒时长与次数，以及可用的夜间阶段时间轴。</p><p className="mt-1 text-xs">默认“合并更新”会保留手动修改；“全部替换”适合明确切换另一份完整账户数据。</p></div>
          <Button className="shrink-0" onClick={() => setFolderOpen(true)}><FolderUp className="h-4 w-4" />选择导出文件夹</Button>
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel"><div className="panel-heading"><div><h2>备份与恢复</h2><p>建议在进行批量修改前导出一次完整备份</p></div><FileJson className="h-5 w-5 text-primary" /></div><div className="space-y-4 text-sm leading-6 text-muted-foreground"><p>完整备份包含跑步、睡眠、晨间记录、备注和估算标记。恢复备份会替换云端全部记录，并同步到其他已登录设备。</p><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={importBusy} onClick={() => fileInput.current?.click()}><Upload className="h-4 w-4" />{importBusy ? '正在导入' : '导入备份'}</Button><input ref={fileInput} className="hidden" type="file" accept="application/json,.json" onChange={(event) => void readBackup(event.target.files?.[0])} /><Button variant="outline" onClick={exportBackup}><Download className="h-4 w-4" />立即导出</Button></div></div></section>
        <section className="panel"><div className="panel-heading"><div><h2>导出干净底表</h2><p>CSV 可用 Excel、WPS 或其他分析工具继续处理</p></div><FileSpreadsheet className="h-5 w-5 text-primary" /></div><div className="space-y-4 text-sm leading-6 text-muted-foreground"><p>导出的表格保留“设备／手动／修正”和“估算”标记，便于区分原始值与后续维护内容。</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => exportCsv('runs')}>导出跑步 CSV</Button><Button variant="outline" onClick={() => exportCsv('sleep')}>导出睡眠 CSV</Button></div></div></section>
      </div>
      <section className="panel"><div className="panel-heading"><div><h2>数据口径</h2><p>这些规则贯穿所有图表和导出</p></div></div><dl className="definition-grid"><div><dt>个人作息</dt><dd>{preferences.sleep.mode === 'ranges' ? `当前采用多档分区：不晚于 ${preferences.sleep.earlyBefore} 为早睡，晚于 ${preferences.sleep.lateAfter} 为晚睡，晚于 ${preferences.sleep.veryLateAfter} 为极晚。` : `当前以 ${preferences.sleep.lateAfter} 为晚睡线，晚于该时间的主睡眠段计为晚睡。`}跨午夜按连续夜间处理；无法判断的日期不参与比例。修改设置会重新计算统计，不改写原始记录。</dd></div><div><dt>平均步频</dt><dd>设备原值优先；缺失时用步数÷用时估算，并保留“估算”标记。</dd></div><div><dt>平均步幅</dt><dd>优先使用可用设备原值，否则用距离÷步数；异常结果留空并提示。</dd></div><div><dt>数据保存</dt><dd>记录保存在当前设备缓存和你的 MySQL 服务器中。离线修改会排队上传；不同设备同时修改同一条记录时，以最后到达服务器的修改为准。</dd></div><div><dt>初始数据</dt><dd>{metadata ? `${metadata.runCount} 次跑步、${metadata.sleepDayCount} 天睡眠、${metadata.sleepSegmentCount} 段睡眠分段；时区 ${metadata.timezone}。` : '云端记录不依赖公开初始文件，新设备登录后直接拉取。'}</dd></div></dl></section>
      <ConfirmDialog open={Boolean(pendingImport)} onOpenChange={(open) => !open && setPendingImport(null)} title="用备份替换云端数据？" description={pendingImport ? `备份中有 ${pendingImport.runs.length} 次跑步和 ${pendingImport.sleepDays.length} 天睡眠。服务器确认后，当前设备及其他登录设备都会使用这份备份。建议先导出当前数据。` : ''} confirmLabel="上传并替换" onConfirm={() => { const data = pendingImport; setPendingImport(null); if (data) void replaceBackup(data) }} />
      {folderOpen && <FolderImportDialog open onOpenChange={setFolderOpen} onImport={importMiFitness} />}
    </div>
  )
}
