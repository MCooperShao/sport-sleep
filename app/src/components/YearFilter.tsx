interface YearFilterProps {
  years: string[]
  value: string
  onChange: (year: string) => void
  month?: string
  onMonthChange?: (month: string) => void
  label?: string
}

export function YearFilter({ years, value, onChange, month = 'all', onMonthChange, label = '时间范围' }: YearFilterProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
        <span className="shrink-0">{label}</span>
        <select className="field-select min-w-28" value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="all">全部历史</option>
          {years.map((year) => <option key={year} value={year}>{year} 年</option>)}
        </select>
      </label>
      {value !== 'all' && onMonthChange && <label className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
        <span className="shrink-0">月份</span>
        <select className="field-select min-w-28" value={month} onChange={(event) => onMonthChange(event.target.value)}>
          <option value="all">全部月份</option>
          {Array.from({ length: 12 }, (_, index) => String(index + 1)).map((value) => <option key={value} value={value}>{Number(value)} 月</option>)}
        </select>
      </label>}
    </div>
  )
}
