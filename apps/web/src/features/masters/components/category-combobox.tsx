import { useMemo, useState } from 'react'
import { Check, ChevronsUpDown, Plus } from 'lucide-react'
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

export type CategoryOption = {
  id: number
  name: string
  type?: string
  parentId?: number | null
  isActive?: boolean
}

type CategoryComboboxProps = {
  categories: readonly CategoryOption[]
  value: string
  onValueChange: (value: string) => void
  id?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  allowNone?: boolean
  noneLabel?: string
  emptyText?: string
  onAddNew?: () => void
  addNewLabel?: string
}

function categorySearchText(category: CategoryOption): string {
  return category.name.toLowerCase()
}

export function CategoryCombobox({
  categories,
  value,
  onValueChange,
  id,
  placeholder = 'Select category',
  disabled,
  className,
  allowNone = false,
  noneLabel = 'None',
  emptyText = 'No matching category.',
  onAddNew,
  addNewLabel = 'Add new category',
}: CategoryComboboxProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const options = useMemo(
    () =>
      categories.map((category) => ({
        category,
        id: String(category.id),
        label: category.name,
      })),
    [categories],
  )

  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return options
    return options.filter(({ category }) => categorySearchText(category).includes(query))
  }, [options, search])

  const isNone = allowNone && value === 'none'
  const selected = options.find((option) => option.id === value)
  const displayLabel = isNone ? noneLabel : selected ? selected.label : placeholder

  const showNoneOption =
    allowNone &&
    (search.trim().length === 0 || noneLabel.toLowerCase().includes(search.trim().toLowerCase()))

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
          className={cn(
            'w-full justify-between font-normal',
            !selected && !isNone && 'text-muted-foreground',
            className,
          )}
        >
          <span className="truncate">{displayLabel}</span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search category..."
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            {filteredOptions.length === 0 && !showNoneOption && !onAddNew ? (
              <div className="py-6 text-center text-sm text-muted-foreground">{emptyText}</div>
            ) : (
              <CommandGroup>
                {showNoneOption ? (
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
            {onAddNew ? (
              <CommandGroup>
                <CommandItem
                  value="__add_new__"
                  onSelect={() => {
                    setOpen(false)
                    setSearch('')
                    onAddNew()
                  }}
                >
                  <span className="flex items-center gap-1">
                    <Plus className="size-3.5" /> {addNewLabel}
                  </span>
                </CommandItem>
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
