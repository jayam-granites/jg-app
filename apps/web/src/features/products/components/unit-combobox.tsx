import { useMemo, useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export type UnitOption = {
  id: number
  code: string
  name: string
  isActive?: boolean
}

type UnitComboboxProps = {
  units: readonly UnitOption[]
  value: string
  onValueChange: (value: string) => void
  id?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  excludeId?: number | null
  allowNone?: boolean
  noneLabel?: string
}

function unitLabel(unit: UnitOption): string {
  return `${unit.code} - ${unit.name}`
}

function unitSearchText(unit: UnitOption): string {
  return `${unit.code} ${unit.name}`.toLowerCase()
}

export function UnitCombobox({
  units,
  value,
  onValueChange,
  id,
  placeholder = 'Select unit',
  disabled,
  className,
  excludeId,
  allowNone = false,
  noneLabel = 'None',
}: UnitComboboxProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const options = useMemo(() => {
    const filtered = excludeId != null ? units.filter((u) => u.id !== excludeId) : units
    return filtered.map((unit) => ({
      unit,
      id: String(unit.id),
      label: unitLabel(unit),
    }))
  }, [units, excludeId])

  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return options
    return options.filter(({ unit }) => unitSearchText(unit).includes(query))
  }, [options, search])

  const isNone = allowNone && value === 'none'
  const selected = options.find((option) => option.id === value)
  const displayLabel = isNone ? noneLabel : selected ? selected.label : placeholder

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
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn('w-full justify-between font-normal', !selected && !isNone && 'text-muted-foreground', className)}
        >
          <span className="truncate">{displayLabel}</span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search unit..."
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            {filteredOptions.length === 0 && (!allowNone || (search.trim().length > 0 && noneLabel.toLowerCase().includes(search.trim().toLowerCase()) === false)) ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                No matching unit.
              </div>
            ) : (
              <CommandGroup>
                {allowNone && (search.trim().length === 0 || noneLabel.toLowerCase().includes(search.trim().toLowerCase())) ? (
                  <CommandItem
                    key="none"
                    value="none"
                    onSelect={() => {
                      onValueChange('none')
                      setOpen(false)
                      setSearch('')
                    }}
                  >
                    <Check
                      className={cn('mr-2 size-4 shrink-0', isNone ? 'opacity-100' : 'opacity-0')}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{noneLabel}</span>
                  </CommandItem>
                ) : null}
                {filteredOptions.map(({ id: optionId, label }) => (
                  <CommandItem
                    key={optionId}
                    value={optionId}
                    onSelect={() => {
                      onValueChange(optionId)
                      setOpen(false)
                      setSearch('')
                    }}
                  >
                    <Check
                      className={cn(
                        'mr-2 size-4 shrink-0',
                        value === optionId ? 'opacity-100' : 'opacity-0',
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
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
