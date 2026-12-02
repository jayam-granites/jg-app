import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Pencil, Loader2, Lock, Trash2, X } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '@/shared/components/data-table'
import type { DataTableFilterableColumn } from '@/shared/components/data-table'
import { PageLayout } from '@/shared/components/page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { TagInput } from '@/components/ui/tag-input'
import {
  useAttributes,
  useCategories,
  useCreateCategory,
  useUpdateCategory,
  useCategoryAttributes,
} from '../hooks/use-masters'
import { useLookupOptions, lookupOptionMap, optionColorClasses } from '../hooks/use-lookups'
import { LOOKUP_GROUPS, uniqueAttributeCode } from '@jg-app/shared'
import { safeParse } from 'valibot'
import { CreateAttributeSchema, CreateCategorySchema, type CategoryAttributeInput } from '@jg-app/validators'
import { cn } from '@/lib/utils'

type CategoryRow = {
  id: number
  name: string
  type: string
  parentName: string | null
  isActive: boolean
}

type AttributeDraft = Omit<CategoryAttributeInput, 'code'> & { key: string; code: string }

export function CategoriesPage() {
  const { data: categoriesRes, isLoading } = useCategories()
  const createCategory = useCreateCategory()
  const updateCategory = useUpdateCategory()
  const { data: typeOptionsRes } = useLookupOptions(LOOKUP_GROUPS.CATEGORY_TYPE)

  const categories = categoriesRes?.data ?? []
  const categoryTypeOptions = typeOptionsRes?.data?.[LOOKUP_GROUPS.CATEGORY_TYPE] ?? []
  const typeOptionMap = useMemo(() => lookupOptionMap(categoryTypeOptions), [categoryTypeOptions])

  const [isOpen, setIsOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<CategoryRow | null>(null)
  const [name, setName] = useState('')
  const [type, setType] = useState<string>('PRODUCT')
  const [parentId, setParentId] = useState<string>('none')
  const [isActive, setIsActive] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)

  // Direct attributes are kept as drafts so brand-new categories can hold
  // unsaved attributes until "Save Category" is pressed.
  const [drafts, setDrafts] = useState<AttributeDraft[]>([])
  const hydratedFor = useRef<string | null>(null)
  const nextKey = useRef(0)
  const inlineEditorRef = useRef<HTMLDivElement>(null)

  const [attrName, setAttrName] = useState('')
  const [attrValues, setAttrValues] = useState<string[]>([])
  const [attrRequired, setAttrRequired] = useState(true)
  const [attrActive, setAttrActive] = useState(true)
  const [editingDraftKey, setEditingDraftKey] = useState<string | null>(null)
  const [attrError, setAttrError] = useState<string | null>(null)

  const [pendingDelete, setPendingDelete] = useState<AttributeDraft | null>(null)

  const editingId = editingItem?.id ?? null
  const { data: attributesRes } = useAttributes()
  const { data: linkedRes } = useCategoryAttributes(editingId)
  const parsedParentId = parentId === 'none' ? null : Number(parentId)
  const inheritanceParentId = parsedParentId && parsedParentId !== editingId ? parsedParentId : null
  const { data: parentAttributesRes } = useCategoryAttributes(inheritanceParentId)

  // Hydrate direct attributes once per opened category. Inherited attributes
  // are deliberately excluded because they are resolved from the parent.
  useEffect(() => {
    if (!isOpen) return
    const key = editingId ? String(editingId) : 'new'
    if (hydratedFor.current === key) return
    if (editingId && !linkedRes?.data) return
    hydratedFor.current = key
    setDrafts(
      editingId
        ? (linkedRes?.data ?? [])
            .filter((attribute) => !attribute.isInherited)
            .map((attribute) => ({
              key: `saved-${attribute.id}`,
              id: attribute.id,
              code: attribute.code,
              name: attribute.name,
              values: attribute.values,
              isRequired: attribute.isRequired,
              isActive: attribute.isActive,
            }))
        : [],
    )
  }, [isOpen, editingId, linkedRes?.data])

  const inheritedAttributes = useMemo(() => {
    const directCodes = new Set(drafts.map((draft) => draft.code.toUpperCase()))
    return (parentAttributesRes?.data ?? []).filter(
      (attribute) => !directCodes.has(attribute.code.toUpperCase()),
    )
  }, [parentAttributesRes?.data, drafts])

  // Code is always derived from the name. Editing an unchanged attribute keeps
  // its existing code so SKUs built from it remain stable.
  const inlineCode = useMemo(() => {
    const trimmedName = attrName.trim()
    if (!trimmedName) return ''

    const current = drafts.find((draft) => draft.key === editingDraftKey)
    if (current?.id && trimmedName === current.name && current.code) return current.code

    const takenCodes = [
      ...(attributesRes?.data ?? [])
        .map((attribute) => attribute.code)
        .filter((code) => code.toUpperCase() !== current?.code.toUpperCase()),
      ...drafts.filter((draft) => draft.key !== editingDraftKey).map((draft) => draft.code),
      ...inheritedAttributes.map((attribute) => attribute.code),
    ]
    return uniqueAttributeCode(trimmedName, takenCodes)
  }, [attrName, attributesRes?.data, drafts, editingDraftKey, inheritedAttributes])

  const categoryMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c.name]))
  }, [categories])

  const tableData: CategoryRow[] = useMemo(() => {
    return categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      type: cat.type,
      parentName: cat.parentId ? categoryMap.get(cat.parentId) || null : null,
      isActive: cat.isActive,
    }))
  }, [categories, categoryMap])

  // Prevent choosing the category itself or any of its descendants as parent.
  const excludedParentIds = useMemo(() => {
    const excluded = new Set<number>()
    if (!editingId) return excluded
    excluded.add(editingId)
    let added = true
    while (added) {
      added = false
      for (const category of categories) {
        if (category.parentId && excluded.has(category.parentId) && !excluded.has(category.id)) {
          excluded.add(category.id)
          added = true
        }
      }
    }
    return excluded
  }, [categories, editingId])

  const parentOptions = useMemo(
    () => categories.filter((cat) => cat.type === type && !excludedParentIds.has(cat.id)),
    [categories, type, excludedParentIds],
  )

  function resetInlineForm() {
    setAttrName('')
    setAttrValues([])
    setAttrRequired(true)
    setAttrActive(true)
    setEditingDraftKey(null)
    setAttrError(null)
  }

  function resetForm() {
    setEditingItem(null)
    setName('')
    setType('PRODUCT')
    setParentId('none')
    setIsActive(true)
    setDrafts([])
    setErrors({})
    setServerError(null)
    setPendingDelete(null)
    hydratedFor.current = null
    resetInlineForm()
  }

  const handleEdit = (item: CategoryRow) => {
    resetForm()
    const original = categories.find((c) => c.id === item.id)
    setEditingItem(item)
    setName(item.name)
    setType(item.type)
    setParentId(original?.parentId ? String(original.parentId) : 'none')
    setIsActive(item.isActive)
    setIsOpen(true)
  }

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open)
    if (!open) resetForm()
  }

  const columns: ColumnDef<CategoryRow>[] = useMemo(
    () => [
      {
        accessorKey: 'name',
        header: 'Name',
        cell: ({ getValue }) => <span className="text-sm font-medium">{getValue() as string}</span>,
      },
      {
        accessorKey: 'type',
        header: 'Type',
        cell: ({ getValue }) => {
          const val = getValue() as string
          const opt = typeOptionMap.get(val)
          return (
            <Badge
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${optionColorClasses(opt)}`}
            >
              {opt?.label ?? val}
            </Badge>
          )
        },
        filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
      },
      {
        accessorKey: 'parentName',
        header: 'Parent',
        cell: ({ getValue }) => (
          <span className="text-sm text-muted-foreground">{(getValue() as string | null) ?? '—'}</span>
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
      {
        id: 'action',
        header: '',
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-md text-muted-foreground/60 hover:text-foreground"
            onClick={() => handleEdit(row.original)}
          >
            <Pencil className="size-4" />
          </Button>
        ),
        size: 56,
      },
    ],
    [handleEdit, typeOptionMap],
  )

  const filterableColumns: DataTableFilterableColumn<CategoryRow>[] = useMemo(
    () => [
      {
        id: 'type',
        title: 'Type',
        options: categoryTypeOptions.map((o) => ({ label: o.label, value: o.value })),
      },
    ],
    [categoryTypeOptions],
  )

  function startEditDraft(draft: AttributeDraft) {
    setEditingDraftKey(draft.key)
    setAttrName(draft.name)
    setAttrValues(draft.values ?? [])
    setAttrRequired(draft.isRequired ?? true)
    setAttrActive(draft.isActive ?? true)
    setAttrError(null)

    // The editor sits below the attribute list inside a scrollable sheet. Bring
    // it into view so clicking the pencil visibly opens the form instead of
    // silently changing controls further down the dialog.
    requestAnimationFrame(() => {
      inlineEditorRef.current?.scrollIntoView({ block: 'center' })
    })
  }

  function saveInlineAttribute() {
    const cleanedValues = attrValues.map((value) => value.trim()).filter(Boolean)
    const code = inlineCode

    const result = safeParse(CreateAttributeSchema, {
      code,
      name: attrName.trim(),
      values: cleanedValues.length ? cleanedValues : undefined,
      isActive: attrActive,
    })
    if (!result.success) {
      setAttrError(result.issues[0]?.message ?? 'Invalid attribute')
      return
    }

    const duplicateDraft = drafts.some(
      (draft) => draft.key !== editingDraftKey && draft.code.toUpperCase() === code,
    )
    const duplicateInherited = inheritedAttributes.some(
      (attribute) => attribute.code.toUpperCase() === code,
    )
    if (duplicateDraft || duplicateInherited) {
      setAttrError('An attribute with this code is already available on this category')
      return
    }

    const current = drafts.find((draft) => draft.key === editingDraftKey)
    const draft: AttributeDraft = {
      key: current?.key ?? `draft-${++nextKey.current}`,
      ...(current?.id ? { id: current.id } : {}),
      code,
      name: attrName.trim(),
      values: cleanedValues,
      isRequired: attrRequired,
      isActive: attrActive,
    }
    setDrafts((previous) =>
      current
        ? previous.map((item) => (item.key === current.key ? draft : item))
        : [...previous, draft],
    )
    resetInlineForm()
  }

  function requestDeleteDraft(draft: AttributeDraft) {
    setPendingDelete(draft)
  }

  function confirmDeleteDraft() {
    if (!pendingDelete) return
    setDrafts((previous) => previous.filter((draft) => draft.key !== pendingDelete.key))
    if (editingDraftKey === pendingDelete.key) resetInlineForm()
    setPendingDelete(null)
  }

  const isEditing = !!editingItem
  const isProductCategory = type === 'PRODUCT'

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrors({})
    setServerError(null)

    const payload = {
      name: name.trim(),
      type: type as 'PRODUCT' | 'EXPENSE' | 'SERVICE' | 'PURCHASE',
      parentId: parsedParentId,
      isActive,
      attributes: isProductCategory
        ? drafts.map(({ key: _key, ...attribute }) => attribute)
        : [],
    }

    const result = safeParse(CreateCategorySchema, payload)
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

    try {
      if (isEditing && editingItem) {
        await updateCategory.mutateAsync({ id: editingItem.id, data: result.output })
      } else {
        await createCategory.mutateAsync(result.output)
      }
      handleOpenChange(false)
    } catch (error: any) {
      setServerError(error.message || 'Something went wrong. Please try again.')
    }
  }

  const isSaving = createCategory.isPending || updateCategory.isPending

  return (
    <PageLayout
      title="Categories"
      description="Manage hierarchical categories for products, expenses, and services"
      action={
        <Button
          onClick={() => {
            resetForm()
            setIsOpen(true)
          }}
          className="rounded-lg shadow-xs"
        >
          <Plus className="mr-2 size-4" /> Add Category
        </Button>
      }
    >
      <DataTable
        columns={columns}
        data={tableData}
        searchKey={{ id: 'name', placeholder: 'Search categories...' }}
        filterableColumns={filterableColumns}
        isLoading={isLoading}
        emptyState={{
          title: 'No categories found',
          description: 'Adjust your search or add a new category',
        }}
      />

      <Sheet open={isOpen} onOpenChange={handleOpenChange}>
        <SheetContent side="right" className="sm:max-w-md flex flex-col h-full justify-between">
          <div className="space-y-6">
            <SheetHeader className="text-left">
              <SheetTitle className="text-xl font-bold">{isEditing ? 'Edit Category' : 'Create Category'}</SheetTitle>
            </SheetHeader>

            {serverError && (
              <div className="p-3 text-sm font-medium text-destructive bg-destructive/10 border border-destructive/20 rounded-lg">
                {serverError}
              </div>
            )}

            <form id="category-form" onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="category-name" className="text-sm font-semibold">
                  Category Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="category-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Italian Granite"
                  className={cn(errors.name && 'border-destructive focus-visible:ring-destructive')}
                />
                {errors.name && (
                  <p className="text-xs font-semibold text-destructive">{errors.name}</p>
                )}
              </div>

              <div className="space-y-3">
                <Label className="text-sm font-semibold">
                  Category Type <span className="text-destructive">*</span>
                </Label>
                <RadioGroup
                  value={type}
                  onValueChange={(val: string) => {
                    setType(val)
                    setParentId('none')
                    if (val !== 'PRODUCT') {
                      setDrafts([])
                      setPendingDelete(null)
                      resetInlineForm()
                    }
                  }}
                >
                  {categoryTypeOptions.map((o) => (
                    <div key={o.value} className="flex items-center gap-2">
                      <RadioGroupItem value={o.value} id={`type-${o.value.toLowerCase()}`} />
                      <Label htmlFor={`type-${o.value.toLowerCase()}`} className="font-normal">{o.label}</Label>
                    </div>
                  ))}
                </RadioGroup>
                {errors.type && (
                  <p className="text-xs font-semibold text-destructive">{errors.type}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="category-parent" className="text-sm font-semibold">
                  Parent Category
                </Label>
                <Select value={parentId} onValueChange={setParentId}>
                  <SelectTrigger id="category-parent">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None (Root Category)</SelectItem>
                    {parentOptions.map((option) => (
                      <SelectItem key={option.id} value={String(option.id)}>
                        {option.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Attributes mapped to the selected parent are inherited automatically.
                </p>
                {errors.parentId && (
                  <p className="text-xs font-semibold text-destructive">{errors.parentId}</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="category-status"
                  checked={isActive}
                  onCheckedChange={(checked) => setIsActive(checked === true)}
                />
                <Label htmlFor="category-status" className="font-normal">Active</Label>
              </div>

              {isProductCategory && (
                <>
                  <Separator />

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-sm font-semibold">Inherited Attributes</Label>
                      <Badge variant="secondary" className="gap-1 rounded-full px-2 py-0.5 text-[10px]">
                        <Lock className="size-3" /> Read-only
                      </Badge>
                    </div>
                    {!inheritanceParentId ? (
                      <p className="text-xs text-muted-foreground">
                        Select a parent category to inherit its attributes.
                      </p>
                    ) : inheritedAttributes.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No attributes are mapped to the selected parent category.
                      </p>
                    ) : (
                      <ScrollArea className="max-h-40 rounded-md border">
                        <div className="space-y-1.5 p-2">
                          {inheritedAttributes.map((attribute) => (
                            <div
                              key={attribute.id}
                              className="flex items-start gap-2 rounded-md border border-dashed px-2.5 py-2"
                            >
                              <Lock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-medium">{attribute.name}</span>
                                  <Badge variant="outline" className="font-mono text-[10px]">
                                    {attribute.code}
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  Inherited from {attribute.sourceCategoryName}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </ScrollArea>
                    )}
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-sm font-semibold">Direct Attributes</Label>
                      <span className="text-xs text-muted-foreground">
                        {drafts.length} defined for this category
                      </span>
                    </div>
                    {drafts.length === 0 ? (
                      <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                        No direct attributes yet. Add one below and it will be mapped to this category.
                      </p>
                    ) : (
                      <ScrollArea className="max-h-48 rounded-md border">
                        <div className="space-y-1.5 p-2">
                          {drafts.map((draft) => (
                            <div
                              key={draft.key}
                              className="flex items-start gap-1.5 rounded-md bg-muted/40 px-2.5 py-2"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-sm font-medium">{draft.name}</span>
                                  <Badge variant="info" className="rounded-full px-2 py-0.5 font-mono text-[10px]">
                                    {draft.code}
                                  </Badge>
                                  {draft.isRequired && (
                                    <Badge variant="warning" className="rounded-full px-2 py-0.5 text-[10px]">
                                      Required
                                    </Badge>
                                  )}
                                </div>
                                <p className="truncate text-xs text-muted-foreground">
                                  {draft.values?.length ? draft.values.join(', ') : 'No values'}
                                </p>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-7 text-muted-foreground hover:text-foreground"
                                onClick={() => startEditDraft(draft)}
                                aria-label={`Edit ${draft.name}`}
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-7 text-muted-foreground hover:text-destructive"
                                onClick={() => requestDeleteDraft(draft)}
                                aria-label={`Delete ${draft.name}`}
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      </ScrollArea>
                    )}

                    <div
                      ref={inlineEditorRef}
                      className={cn(
                        'space-y-3 rounded-lg border bg-muted/20 p-3',
                        editingDraftKey && 'border-primary/40 ring-1 ring-primary/20',
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {editingDraftKey ? 'Edit attribute' : 'Add attribute'}
                        </Label>
                        {editingDraftKey && (
                          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={resetInlineForm}>
                            <X className="mr-1 size-3" /> Cancel edit
                          </Button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label htmlFor="inline-attr-code" className="text-xs">Generated code</Label>
                          <Input
                            id="inline-attr-code"
                            value={inlineCode}
                            readOnly
                            placeholder="Generated from name"
                            className="font-mono uppercase bg-muted"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="inline-attr-name" className="text-xs">Name</Label>
                          <Input
                            id="inline-attr-name"
                            value={attrName}
                            onChange={(e) => setAttrName(e.target.value)}
                            placeholder="e.g. Type"
                          />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Code is generated from the name; repeated names get _2, _3, etc.
                      </p>

                      <div className="space-y-1">
                        <Label className="text-xs">Values</Label>
                        <TagInput
                          key={editingDraftKey ?? 'new'}
                          value={attrValues}
                          onChange={setAttrValues}
                          placeholder="Type value and press Enter..."
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-4">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id="inline-attr-required"
                            checked={attrRequired}
                            onCheckedChange={(checked) => setAttrRequired(checked === true)}
                          />
                          <Label htmlFor="inline-attr-required" className="text-xs font-normal">Required</Label>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id="inline-attr-active"
                            checked={attrActive}
                            onCheckedChange={(checked) => setAttrActive(checked === true)}
                          />
                          <Label htmlFor="inline-attr-active" className="text-xs font-normal">Active</Label>
                        </div>
                      </div>

                      {attrError && <p className="text-xs font-semibold text-destructive">{attrError}</p>}

                      <Button type="button" variant="outline" size="sm" className="w-full" onClick={saveInlineAttribute}>
                        <Plus className="mr-1 size-3.5" />
                        {editingDraftKey ? 'Update attribute' : 'Add attribute to category'}
                      </Button>
                    </div>
                  </div>
                </>
              )}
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
              form="category-form"
              disabled={isSaving}
              className="flex-1 font-semibold"
            >
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" /> Saving...
                </>
              ) : (
                'Save Category'
              )}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
        title="Remove attribute?"
        description={`'${pendingDelete?.name ?? ''}' will be removed from this category when you save. Unused attributes are deleted permanently.`}
        onConfirm={confirmDeleteDraft}
      />
    </PageLayout>
  )
}
