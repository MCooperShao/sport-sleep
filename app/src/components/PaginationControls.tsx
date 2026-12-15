import { useState } from 'react'
import { Button } from '@/components/ui/button'

interface PaginationControlsProps {
  currentPage: number
  totalPages: number
  onChange: (page: number) => void
  label: string
}

type PageItem = number | 'ellipsis-start' | 'ellipsis-end'

function pageItems(current: number, total: number): PageItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  const start = Math.max(2, Math.min(current - 1, total - 4))
  const end = Math.min(total - 1, Math.max(current + 1, 5))
  const middle = Array.from({ length: end - start + 1 }, (_, index) => start + index)
  return [1, ...(start > 2 ? ['ellipsis-start' as const] : []), ...middle, ...(end < total - 1 ? ['ellipsis-end' as const] : []), total]
}

export function PaginationControls({ currentPage, totalPages, onChange, label }: PaginationControlsProps) {
  const [jumpDraft, setJumpDraft] = useState({ page: currentPage, value: String(currentPage) })
  const jump = jumpDraft.page === currentPage ? jumpDraft.value : String(currentPage)
  const setJump = (value: string) => setJumpDraft({ page: currentPage, value })

  function go(page: number) {
    const next = Math.max(1, Math.min(totalPages, page))
    setJumpDraft({ page: next, value: String(next) })
    onChange(next)
  }
  function submit(event?: React.FormEvent) {
    event?.preventDefault()
    const parsed = Number(jump)
    go(Number.isFinite(parsed) ? Math.trunc(parsed) : currentPage)
  }

  return (
    <nav className="pagination" aria-label={label}>
      <span>第 <b className="text-foreground">{currentPage}</b>／{totalPages} 页</span>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button className="min-h-11" variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => go(currentPage - 1)}>上一页</Button>
        <div className="hidden items-center gap-1 md:flex">
          {pageItems(currentPage, totalPages).map((item) => typeof item === 'number' ? (
            <Button key={item} className="min-h-11 w-11 px-0" variant={item === currentPage ? 'default' : 'outline'} size="sm" aria-label={`第 ${item} 页`} aria-current={item === currentPage ? 'page' : undefined} onClick={() => go(item)}>{item}</Button>
          ) : <span key={item} className="w-5 text-center" aria-hidden="true">…</span>)}
        </div>
        <form className="flex items-center gap-2" onSubmit={submit} noValidate>
          <label className="sr-only" htmlFor={`${label}-page-input`}>跳转到第几页</label>
          <input
            id={`${label}-page-input`}
            className="field-input min-h-11 w-20 px-2 text-center tabular-nums"
            type="number"
            inputMode="numeric"
            min={1}
            max={totalPages}
            value={jump}
            onChange={(event) => setJump(event.target.value)}
            onBlur={() => { if (jump && Number(jump) !== currentPage) submit() }}
            aria-label={`跳转到第几页，共 ${totalPages} 页`}
          />
          <Button className="min-h-11" type="submit" variant="outline" size="sm">跳转</Button>
        </form>
        <Button className="min-h-11" variant="outline" size="sm" disabled={currentPage >= totalPages} onClick={() => go(currentPage + 1)}>下一页</Button>
      </div>
    </nav>
  )
}
