import { useMemo, useState, useEffect } from 'react'
import { Plus, Loader2, Trash2 } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '@/shared/components/data-table'
import type { DataTableRowAction } from '@/shared/components/data-table'
import { PageLayout } from '@/shared/components/page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TagInput } from '@/components/ui/tag-input'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useAuth } from '@/providers/auth'
import {
  useAttributes,
  useCategories,
  useCreateAttribute,
  useUpdateAttribute,
  useDeleteAttribute,
  useAttributeValues,
} from '../hooks/use-masters'
import { safeParse } from 'valibot'
import { CreateAttributeSchema } from '@jg-app/validators'
import { uniqueAttributeCode } from '@jg-app/shared'
import { cn } from '@/lib/utils'

type AttributeRow = {
  id: number
  code: string
  name: string
  valuesCount: number
  isActive: boolean
  categoryId: number | null
  categoryName: string | null
  parentCategoryId: number | null
  parentCategoryName: string | null
}

export function AttributesPage() {
  const { data: attributesRes, isLoading } = useAttributes()
  const { data: categoriesRes } = useCategories()
  const createAttribute = useCreateAttribute()
  const updateAttribute = useUpdateAttribute()
  const deleteAttribute = useDeleteAttribute()
  const { hasPermission } = useAuth()
  const canWrite = hasPermission('catalog:write')

  const attributes = attributesRes?.data ?? []
  const categories = categoriesRes?.data ?? []

  const [isOpen, setIsOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<AttributeRow | null>(null)
  const [name, setName] = useState('')
  const [values, setValues] = useState<string[]>([])
  const [categoryId, setCategoryId] = useState('none')
  const [isActive, setIsActive] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<AttributeRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const editId = editingItem?.id ?? null
  const isEditing = !!editingItem
  const { data: existingValuesRes } = useAttributeValues(editId)

  const generatedCode = useMemo(() => {
    const trimmedName = name.trim()
    if (!trimmedName) return ''
    if (editingItem && trimmedName === editingItem.name && editingItem.code) {
      return editingItem.code
    }
    const takenCodes = attributes
      .map((attribute) => attribute.code)
      .filter((code) => code.toUpperCase() !== editingItem?.code.toUpperCase())
    return uniqueAttributeCode(trimmedName, takenCodes)
  }, [attributes, editingItem, name])

  useEffect(() => {
    if (editId && existingValuesRes?.data) {
      const existing = (existingValuesRes as any).data.map((v: any) => v.value)
      const merged = [...new Set([...existing])]
      setValues(merged)
    }
  }, [editId, existingValuesRes])

  const tableData: AttributeRow[] = useMemo(() => {
    return attributes.map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      valuesCount: a._count.values,
      isActive: a.isActive,
      categoryId: a.categoryId,
      categoryName: a.categoryName,
      parentCategoryId: a.parentCategoryId,
      parentCategoryName: a.parentCategoryName,
    }))
  }, [attributes])

  const rowActions: DataTableRowAction<AttributeRow>[] = useMemo(
    () => [
      {
        label: 'Edit',
        onClick: (item) => {
          setEditingItem(item)
          setName(item.name)
          setValues([])
          setCategoryId(item.categoryId ? String(item.categoryId) : 'none')
          setIsActive(item.isActive)
          setErrors({})
          setServerError(null)
          setIsOpen(true)
        },
      },
      {
        label: 'Delete',
        icon: Trash2,
        variant: 'destructive',
        onClick: (item) => {
          setPendingDelete(item)
          setDeleteError(null)
        },
      },
    ],
    [],
  )

  const columns: ColumnDef<AttributeRow>[] = useMemo(
    () => [
      {
        accessorKey: 'code',
        header: 'Code',
        cell: ({ getValue }) => (
          <span className="font-mono text-sm font-medium">{getValue() as string}</span>
        ),
      },
      {
        accessorKey: 'name',
        header: 'Name',
        cell: ({ getValue }) => <span className="text-sm">{getValue() as string}</span>,
      },
      {
        accessorKey: 'categoryName',
        header: 'Category',
        cell: ({ getValue }) => {
          const value = getValue() as string | null
          return value ? (
            <Badge variant="info" className="rounded-full px-2.5 py-0.5 text-xs font-medium">
              {value}
            </Badge>
          ) : (
            <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-xs font-medium">
              Global
            </Badge>
          )
        },
        filterFn: (row, id, value: string[]) =>
          value.includes((row.getValue(id) as string | null) ?? 'Global'),
      },
      {
        accessorKey: 'parentCategoryName',
        header: 'Parent Category',
        cell: ({ getValue }) => {
          const value = getValue() as string | null
          return value ? (
            <Badge variant="warning" className="rounded-full px-2.5 py-0.5 text-xs font-medium">
              {value}
            </Badge>
          ) : (
            <span className="text-sm text-muted-foreground">—</span>
          )
        },
        filterFn: (row, id, value: string[]) =>
          value.includes((row.getValue(id) as string | null) ?? '—'),
      },
      {
        accessorKey: 'valuesCount',
        header: 'Values',
        cell: ({ getValue }) => (
          <span className="text-sm text-muted-foreground">{getValue() as number}</span>
        ),
      },
      {
        accessorKey: 'isActive',
        header: 'Status',
        cell: ({ getValue }) => {
          const active = getValue() as boolean
          return (
            <Badge
              variant={active ? 'default' : 'secondary'}
              className="rounded-full border-0 px-2.5 py-0.5 text-xs font-medium"
            >
              {active ? 'Active' : 'Inactive'}
            </Badge>
          )
        },
        filterFn: (row, id, value: string[]) => value.includes(String(row.getValue(id))),
      },
    ],
    [],
  )

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open)
    if (!open) {
      setEditingItem(null)
      setName('')
      setValues([])
      setCategoryId('none')
      setIsActive(true)
      setErrors({})
      setServerError(null)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    try {
      await deleteAttribute.mutateAsync(pendingDelete.id)
      setPendingDelete(null)
      setDeleteError(null)
    } catch (error: any) {
      setDeleteError(error.message || 'Failed to delete attribute')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrors({})
    setServerError(null)

    const filteredValues = values.map((v) => v.trim()).filter(Boolean)

    const parsedCategoryId = categoryId === 'none' ? null : Number(categoryId)

    const result = safeParse(CreateAttributeSchema, {
      code: generatedCode,
      name: name.trim(),
      values: filteredValues.length ? filteredValues : undefined,
      isActive,
      categoryId: parsedCategoryId,
    })

    if (!result.success) {
      const fieldErrors: Record<string, string> = {}
      for (const issue of result.issues) {
        const path = issue.path?.[0]?.key
        if (typeof path === 'string') {
          fieldErrors[path] = issue.message
        }
      }
      setErrors(fieldErrors)
      return
    }

    const data = {
      code: generatedCode,
      name: name.trim(),
      values: filteredValues.length ? filteredValues : undefined,
      isActive,
      categoryId: parsedCategoryId,
    }

    if (isEditing) {
      updateAttribute.mutate(
        { id: editingItem.id, data },
        {
          onSuccess: () => handleOpenChange(false),
          onError: (err: any) => setServerError(err.message || 'Something went wrong. Please try again.'),
        },
      )
    } else {
      createAttribute.mutate(
        data,
        {
          onSuccess: () => handleOpenChange(false),
          onError: (err: any) => setServerError(err.message || 'Something went wrong. Please try again.'),
        },
      )
    }
  }

  return (
    <PageLayout
      title="Attributes"
      description="Define product attributes like thickness, finish, and size for variant management"
      action={
        canWrite ? (
          <Button onClick={() => setIsOpen(true)} className="rounded-lg shadow-xs">
            <Plus className="mr-2 size-4" /> Create Attribute
          </Button>
        ) : undefined
      }
    >
      <DataTable
        columns={columns}
        data={tableData}
        searchKey={{ id: 'name', placeholder: 'Search attributes...' }}
        rowActions={canWrite ? rowActions : undefined}
        isLoading={isLoading}
        emptyState={{
          title: 'No attributes found',
          description: 'Adjust your search or add a new attribute',
        }}
      />

      <Sheet open={isOpen} onOpenChange={handleOpenChange}>
        <SheetContent side="right" className="sm:max-w-md flex flex-col h-full justify-between">
          <div className="space-y-6">
            <SheetHeader className="text-left">
              <SheetTitle className="text-xl font-bold">{isEditing ? 'Edit Attribute' : 'Create Attribute'}</SheetTitle>
            </SheetHeader>

            {serverError && (
              <div className="p-3 text-sm font-medium text-destructive bg-destructive/10 border border-destructive/20 rounded-lg">
                {serverError}
              </div>
            )}

            <form id="attribute-form" onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="attr-code" className="text-sm font-semibold">
                  Generated code
                </Label>
                <Input
                  id="attr-code"
                  value={generatedCode}
                  readOnly
                  placeholder="Enter a name to generate a code"
                  className={cn(
                    'font-mono uppercase bg-muted',
                    errors.code && 'border-destructive focus-visible:ring-destructive',
                  )}
                />
                <p className="text-xs text-muted-foreground">
                  Automatically derived from the name. Repeated names get _2, _3, etc.
                </p>
                {errors.code && (
                  <p className="text-xs font-semibold text-destructive">{errors.code}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="attr-name" className="text-sm font-semibold">
                  Attribute Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="attr-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Color"
                  className={cn(errors.name && 'border-destructive focus-visible:ring-destructive')}
                />
                {errors.name && (
                  <p className="text-xs font-semibold text-destructive">{errors.name}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold">Attribute Values</Label>
                <TagInput
                  value={values}
                  onChange={setValues}
                  placeholder="Type value and press Enter..."
                />
                <p className="text-xs text-muted-foreground">
                  Press Enter or comma to add a value. Click X to remove.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="attr-category" className="text-sm font-semibold">Map to category</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger id="attr-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None (Global attribute)</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={String(category.id)}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Selecting a category maps this attribute to it automatically.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="attr-status"
                  checked={isActive}
                  onCheckedChange={(checked) => setIsActive(checked === true)}
                />
                <Label htmlFor="attr-status" className="font-normal">Active</Label>
              </div>
            </form>
          </div>

          <div className="flex gap-3 pt-6 border-t mt-auto">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="attribute-form"
              disabled={createAttribute.isPending || updateAttribute.isPending}
              className="flex-1 font-semibold"
            >
              {createAttribute.isPending || updateAttribute.isPending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" /> Saving...
                </>
              ) : (
                'Save Attribute'
              )}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(null)
            setDeleteError(null)
          }
        }}
        title="Delete attribute?"
        description={`'${pendingDelete?.name ?? ''}' will be permanently deleted. Attributes used by product variants cannot be deleted.`}
        isPending={deleteAttribute.isPending}
        error={deleteError}
        onConfirm={confirmDelete}
      />
    </PageLayout>
  )
}
