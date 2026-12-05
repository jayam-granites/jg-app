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

export type SupplierOption = {
  id: number
  name: string
  mobile?: string | null
  isActive?: boolean
}

type SupplierComboboxProps = {
  suppliers: readonly SupplierOption[]
  value: string
  onValueChange: (value: string) => void
  id?: string
  placeholder?: string
  disabled?: boolean
  className?: string
}

export function SupplierCombobox({
  suppliers,
  value,
  onValueChange,
  id,
  placeholder = 'Select supplier',
  disabled,
  className,
}: SupplierComboboxProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const options = useMemo(
    () =>
      suppliers.map((s) => ({
        supplier: s,
        id: String(s.id),
        label: s.name,
      })),
    [suppliers],
  )

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return options
    return options.filter(({ supplier }) => {
      const hay = `${supplier.name} ${supplier.mobile ?? ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [options, search])

  const selected = options.find((o) => o.id === value)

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
          className={cn('w-full justify-between font-normal', !selected && 'text-muted-foreground', className)}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search supplier..." value={search} onValueChange={setSearch} />
          <CommandList>
            {filteredOptions.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">No matching supplier.</div>
            ) : (
              <CommandGroup>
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
                      className={cn('mr-2 size-4 shrink-0', value === optionId ? 'opacity-100' : 'opacity-0')}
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
