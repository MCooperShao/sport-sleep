import { CircleAlert, Pencil, Plus, Watch } from 'lucide-react'
import type { RecordOrigin } from '@/types/health'

export function OriginBadge({ origin }: { origin: RecordOrigin }) {
  if (origin === 'device') return <span className="record-badge"><Watch className="h-3 w-3" />设备</span>
  if (origin === 'manual') return <span className="record-badge"><Plus className="h-3 w-3" />手动</span>
  return <span className="record-badge"><Pencil className="h-3 w-3" />修正</span>
}

export function EstimateBadge() {
  return <span className="estimate-badge" title="由距离、步数或用时换算">估算</span>
}

export function FlagBadge({ text }: { text: string }) {
  return <span className="flag-badge"><CircleAlert className="h-3 w-3" />{text}</span>
}
