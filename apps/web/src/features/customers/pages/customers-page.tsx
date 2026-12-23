import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { PageLayout } from '@/shared/components/page-layout'
import { Button } from '@/components/ui/button'
import { DataTable } from '@/shared/components/data-table/data-table'
import type { DataTableRowAction } from '@/shared/components/data-table'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCreateResource } from '@/features/resources/hooks/use-resources'
import { useCustomers, useDeleteCustomer, useUpdateCustomer } from '../hooks/use-customers'

type TradeContactType = 'ENGINEER' | 'BUILDER' | 'MASTRI'

export function CustomersPage() {
  const navigate = useNavigate()
  const { data: res } = useCustomers()
  const data = useMemo(() => (res as any)?.data ?? [], [res])
  const updateCustomer = useUpdateCustomer()
  const deleteCustomer = useDeleteCustomer()
  const createResource = useCreateResource()
  const [editCustomer, setEditCustomer] = useState<any | null>(null)
  const [convertCustomer, setConvertCustomer] = useState<any | null>(null)
  const [convertType, setConvertType] = useState<TradeContactType>('ENGINEER')
  const [convertError, setConvertError] = useState('')
  const [form, setForm] = useState<Record<string, string>>({})

  const openEdit = (customer: any) => {
    setEditCustomer(customer)
    setForm({
      name: customer.name ?? '',
      mobile: customer.mobile ?? '',
      alternateMobile: customer.alternateMobile ?? '',
      address: customer.address ?? '',
      city: customer.city ?? '',
      state: customer.state ?? '',
      pincode: customer.pincode ?? '',
      gstNumber: customer.gstNumber ?? '',
    })
  }

  const saveEdit = () => {
    if (!editCustomer) return
    updateCustomer.mutate({
      id: editCustomer.id,
      data: Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim() || undefined])),
    }, { onSuccess: () => setEditCustomer(null) })
  }

  const convert = () => {
    if (!convertCustomer) return
    setConvertError('')
    if (!String(convertCustomer.mobile ?? '').trim()) {
      setConvertError('A mobile number is required to create a trade contact')
      return
    }
    const address = [convertCustomer.address, convertCustomer.city, convertCustomer.state, convertCustomer.pincode]
      .filter(Boolean).join(', ')
    createResource.mutate({
      name: convertCustomer.name,
      mobile: convertCustomer.mobile,
      contactType: convertType,
      productNotes: 'Converted from customer',
      address: address || undefined,
    }, {
      onSuccess: () => setConvertCustomer(null),
      onError: (error) => setConvertError(error.message),
    })
  }

  const rowActions: DataTableRowAction<any>[] = [
    { label: 'Edit Customer', icon: Pencil, onClick: openEdit },
    { label: 'Convert to Trade Contact', icon: RefreshCw, onClick: (customer) => {
      setConvertCustomer(customer)
      setConvertType('ENGINEER')
      setConvertError('')
    } },
    {
      label: 'Delete Customer',
      icon: Trash2,
      variant: 'destructive',
      onClick: (customer) => {
        if (window.confirm(`Delete customer ${customer.name}? This cannot be undone.`)) {
          deleteCustomer.mutate(customer.id)
        }
      },
    },
  ]

  const columns = useMemo(
    () => [
      { accessorKey: 'name', header: 'Name' },
      { accessorKey: 'mobile', header: 'Mobile' },
      { accessorKey: 'city', header: 'City' },
      { accessorKey: 'gstNumber', header: 'GST' },
    ],
    [],
  )

  return (
    <PageLayout
      title="Customers"
      description="Manage customers"
      action={
        <Button size="sm" className="rounded-lg" onClick={() => navigate({ to: '/customers/create' })}>
          <Plus className="mr-1.5 size-4" /> New Customer
        </Button>
      }
    >
      <DataTable columns={columns} data={data} rowActions={rowActions} />
      <Sheet open={!!editCustomer} onOpenChange={(open) => !open && setEditCustomer(null)}>
        <SheetContent side="right" className="overflow-y-auto sm:max-w-md">
          <SheetHeader><SheetTitle>Edit customer</SheetTitle></SheetHeader>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {[
              ['name', 'Name'],
              ['mobile', 'Mobile'],
              ['alternateMobile', 'Alternate Mobile'],
              ['gstNumber', 'GST Number'],
              ['city', 'City'],
              ['state', 'State'],
              ['pincode', 'Pincode'],
            ].map(([key, label]) => (
              <div key={key} className="space-y-1.5">
                <Label>{label}</Label>
                <Input value={form[key] ?? ''} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} />
              </div>
            ))}
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Address</Label>
              <Input value={form.address ?? ''} onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} />
            </div>
          </div>
          <div className="mt-6 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setEditCustomer(null)}>Cancel</Button>
            <Button className="flex-1" disabled={updateCustomer.isPending || !form.name?.trim()} onClick={saveEdit}>
              {updateCustomer.isPending ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
      <Dialog open={!!convertCustomer} onOpenChange={(open) => !open && setConvertCustomer(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Convert to Trade Contact</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            Create {convertCustomer?.name || 'this customer'} in Trade Contacts. The customer record will be kept.
          </p>
          <div className="space-y-1.5">
            <Label>Trade contact type</Label>
            <Select value={convertType} onValueChange={(value) => setConvertType(value as TradeContactType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(['ENGINEER', 'BUILDER', 'MASTRI'] as const).map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {convertError && <p className="text-sm text-destructive">{convertError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConvertCustomer(null)}>Cancel</Button>
            <Button disabled={createResource.isPending} onClick={convert}>{createResource.isPending ? 'Converting...' : 'Convert'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}
