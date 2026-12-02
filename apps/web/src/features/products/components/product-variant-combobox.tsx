import { useMemo, useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import type { ProductVariantAttribute } from '@jg-app/shared'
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
import { formatProductVariantLabel } from '../product-display'

export type ProductVariantOption = {
  id: number
  skuCode?: string | null
  attributes?: ProductVariantAttribute[] | null
  product?: { name?: string | null } | null
  productName?: string | null
}

type ProductVariantComboboxProps = {
  variants: readonly ProductVariantOption[]
  value: string
  onValueChange: (value: string) => void
  id?: string
  placeholder?: string
  disabled?: boolean
  className?: string
}

function variantProductName(variant: ProductVariantOption): string {
  return variant.product?.name ?? variant.productName ?? ''
}

function variantLabel(variant: ProductVariantOption): string {
  return formatProductVariantLabel(variantProductName(variant), variant.attributes)
}

function variantSearchText(variant: ProductVariantOption): string {
  const attributes = (variant.attributes ?? [])
    .map((attribute) => `${attribute.attribute?.name ?? ''} ${attribute.attributeValue?.value ?? ''}`)
    .join(' ')
  return `${variantLabel(variant)} ${variant.skuCode ?? ''} ${attributes}`.toLowerCase()
}

/**
 * Searchable product-variant picker built on shadcn Command + Popover.
 * Options use the same product name + variant attribute label as the products list.
 */
export function ProductVariantCombobox({
  variants,
  value,
  onValueChange,
  id,
  placeholder = 'Select product variant',
  disabled,
  className,
}: ProductVariantComboboxProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const options = useMemo(
    () =>
      variants.map((variant) => ({
        variant,
        id: String(variant.id),
        label: variantLabel(variant),
      })),
    [variants],
  )

  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return options
    return options.filter(({ variant }) => variantSearchText(variant).includes(query))
  }, [options, search])

  const selected = options.find((option) => option.id === value)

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
          onClick={() => setSearch('')}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search product, variant or SKU..."
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            {filteredOptions.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                No matching product variant.
              </div>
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
