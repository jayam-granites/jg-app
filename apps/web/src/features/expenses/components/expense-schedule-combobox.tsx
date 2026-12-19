import { useMemo, useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export function ExpenseScheduleCombobox({
  schedules,
  value,
  onValueChange,
}: {
  schedules: readonly { id: number; title: string }[]
  value: string
  onValueChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const options = useMemo(
    () => schedules.map((schedule) => ({ id: String(schedule.id), label: schedule.title })),
    [schedules],
  )
  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase()
    return query ? options.filter((option) => option.label.toLowerCase().includes(query)) : options
  }, [options, search])

  const isNone = !value
  const selected = options.find((option) => option.id === value)
  const displayLabel = isNone ? 'None (one-time expense)' : selected?.label ?? 'None (one-time expense)'

  const select = (next: string) => {
    onValueChange(next)
    setOpen(false)
    setSearch('')
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) setSearch('')
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn('w-full justify-between font-normal', isNone && 'text-muted-foreground')}
        >
          <span className="truncate">{displayLabel}</span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search schedule..." value={search} onValueChange={setSearch} />
          <CommandList>
            {filteredOptions.length === 0 && search.trim().length > 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">No matching schedule.</div>
            ) : (
              <CommandGroup>
                <CommandItem value="none" onSelect={() => select('')}>
                  <Check className={cn('mr-2 size-4 shrink-0', isNone ? 'opacity-100' : 'opacity-0')} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">None (one-time expense)</span>
                </CommandItem>
                {filteredOptions.map((option) => (
                  <CommandItem key={option.id} value={option.id} onSelect={() => select(option.id)}>
                    <Check
                      className={cn('mr-2 size-4 shrink-0', value === option.id ? 'opacity-100' : 'opacity-0')}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
