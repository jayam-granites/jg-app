import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Check, ChevronsUpDown, Eye, Loader2, Plus, Save, Trash2, Truck, UserPlus } from 'lucide-react'
import { api } from '@/lib/api'
import { PageLayout } from '@/shared/components/page-layout'
import { PageLoading } from '@/shared/components/page-loading'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command'
import { cn } from '@/lib/utils'
import dayjs from '@/lib/dayjs'
import { useCustomers, useCustomer, useCreateCustomer, useUpdateCustomer } from '@/features/customers/hooks/use-customers'
import { useMeasurement } from '@/features/measurements/hooks/use-measurements'
import { useProducts } from '@/features/products/hooks/use-products'
import { formatProductVariantLabel } from '@/features/products/product-display'
import { useTransportProviders, useCreateTransport } from '@/features/transport/hooks/use-transport'
import { useAuth } from '@/providers/auth'
import { useCreateInvoice, useEditInvoice, useInvoice, useInvoiceNumbering } from '../hooks/use-invoices'
import { InvoicePdfPreviewDialog } from '../components/invoice-pdf-preview-dialog'
import { nextInvoiceNumber, roundInvoiceSqft, type InvoiceNumberScope } from '@jg-app/shared'

type InvoiceLine = {
  key: string
  productId?: number
  productVariantId?: number
  name: string
  hsnCode?: string
  unitId?: number
  unitCode?: string
  unitName?: string
  secondaryUnitId?: number
  secondaryUnitCode?: string
  secondaryUnitName?: string
  slabCount: number
  sqft: number
  rate: number
  isLoadingApplicable: boolean
}

type PassThroughExpense = {
  key: string
  description: string
  vendorName: string
  costAmount: string
  customerCharge: string
  isPaid: boolean
  paymentMode: string
  accountId: string
}

const PAYMENT_METHODS = [
  { value: 'Cash', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'Account', label: 'Account' },
]

const PAYMENT_METHOD_ACCOUNT_TYPES: Record<string, string> = {
  Cash: 'CASH',
  UPI: 'UPI',
  Account: 'BANK_ACCOUNT',
}

const PAYMENT_METHOD_DEFAULT_ACCOUNT_NAMES: Record<string, string> = {
  Cash: 'Vijay (In Hand)',
  UPI: 'Vijay UPI',
}

function getDefaultPaymentAccount(
  paymentMethod: string,
  accounts: { id: number; name: string; type: string; ownerTag?: string | null }[],
) {
  const accountType = PAYMENT_METHOD_ACCOUNT_TYPES[paymentMethod]
  if (!accountType) return undefined

  const matchingAccounts = accounts.filter((account) => account.type === accountType)
  const defaultName = PAYMENT_METHOD_DEFAULT_ACCOUNT_NAMES[paymentMethod]?.toLowerCase()
  return matchingAccounts.find((account) => account.name.trim().toLowerCase() === defaultName)
    ?? matchingAccounts.find((account) => account.ownerTag?.trim().toLowerCase() === 'vijay')
    ?? matchingAccounts[0]
}

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function todayInvoiceDate(): string {
  return dayjs().tz('Asia/Kolkata').format('YYYY-MM-DD')
}

function toInvoiceDateInput(value?: string | Date | null): string {
  if (!value) return todayInvoiceDate()
  const parsed = dayjs(value)
  return parsed.isValid() ? parsed.tz('Asia/Kolkata').format('YYYY-MM-DD') : todayInvoiceDate()
}

function isInvoiceDateInputValid(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T12:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function makeKey() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function productVariant(product: any) {
  return product?.variants?.find((v: any) => v.isActive !== false) ?? product?.variants?.[0]
}

function productRate(product: any) {
  return Number(productVariant(product)?.sellingPrice ?? 0) || 0
}

function variantUnits(product: any) {
  const variant = productVariant(product)
  return {
    productVariantId: variant?.id as number | undefined,
    unitId: variant?.unitId as number | undefined,
    unitCode: (variant?.unit?.code ?? '') as string,
    unitName: (variant?.unit?.name ?? '') as string,
    secondaryUnitId: (variant?.secondaryUnitId ?? undefined) as number | undefined,
    secondaryUnitCode: (variant?.secondaryUnit?.code ?? '') as string,
    secondaryUnitName: (variant?.secondaryUnit?.name ?? '') as string,
  }
}

export function CreateInvoicePage({ invoiceId }: { invoiceId?: number } = {}) {
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as {
    customerId?: number
    measurementId?: number
    externalExpense?: boolean
  }

  const { hasPermission, isLoading: authLoading } = useAuth()
  const canEditSavedInvoice = hasPermission('invoices:manage')
  const isEditing = invoiceId !== undefined && invoiceId !== null

  const createInvoice = useCreateInvoice()
  const editInvoice = useEditInvoice()
  const { data: editingRes, isLoading: editingLoading } = useInvoice(invoiceId ?? null)
  const editingInvoice = isEditing ? (editingRes as any)?.data : null
  const createCustomer = useCreateCustomer()
  const updateCustomer = useUpdateCustomer()
  const createTransport = useCreateTransport()

  const { data: customersRes } = useCustomers()
  const [customerId, setCustomerId] = useState<number | null>(search.customerId ?? null)
  const { data: customerRes } = useCustomer(customerId)
  const { data: measurementRes } = useMeasurement(search.measurementId ?? null)
  const { data: productsRes } = useProducts()
  const { data: transportRes } = useTransportProviders()
  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: async () => {
      const res = await api.accounts.$get()
      return res.json()
    },
  })

  const customers = customersRes?.data ?? []
  const products = productsRes?.data ?? []
  const transportProviders = transportRes?.data ?? []
  const measurement = measurementRes?.data
  const customer = customerRes?.data
  const selectedCustomer = customers.find((c: any) => c.id === customerId) ?? customer

  const [lines, setLines] = useState<InvoiceLine[]>([])
  const [loadingRate, setLoadingRate] = useState('6')
  const [loadingAmountInput, setLoadingAmountInput] = useState('')
  const [loadingAmountTouched, setLoadingAmountTouched] = useState(false)
  const [invoiceType, setInvoiceType] = useState<InvoiceNumberScope>('normal')
  const [invoiceNumberInput, setInvoiceNumberInput] = useState('')
  const [invoiceDate, setInvoiceDate] = useState(todayInvoiceDate)
  const [gstNumber, setGstNumber] = useState('')
  const [isHalfGst, setIsHalfGst] = useState(false)
  const [transportEnabled, setTransportEnabled] = useState(false)
  const [transportProviderId, setTransportProviderId] = useState('')
  const [transportVehicleNumber, setTransportVehicleNumber] = useState('')
  const [transportAmount, setTransportAmount] = useState('')
  const [receivedAmount, setReceivedAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('Cash')
  const [accountId, setAccountId] = useState('')
  const [remarks, setRemarks] = useState('')
  const [passThroughExpenses, setPassThroughExpenses] = useState<PassThroughExpense[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)

  useEffect(() => {
    const requested =
      search.externalExpense === true || (search.externalExpense as unknown) === 'true'
    if (!requested || (isEditing && editingLoading)) return

    setPassThroughExpenses((current) =>
      current.length
        ? current
        : [{
            key: makeKey(),
            description: '',
            vendorName: '',
            costAmount: '',
            customerCharge: '',
            isPaid: false,
            paymentMode: '',
            accountId: '',
          }],
    )

    const timers = [100, 400, 900].map((delay) =>
      window.setTimeout(() => {
        document.getElementById('external-pass-through-expenses')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        })
      }, delay),
    )
    const addRowTimer = window.setTimeout(() => {
      setPassThroughExpenses((current) =>
        current.length
          ? current
          : [{
              key: makeKey(),
              description: '',
              vendorName: '',
              costAmount: '',
              customerCharge: '',
              isPaid: false,
              paymentMode: '',
              accountId: '',
            }],
      )
    }, 900)
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
      window.clearTimeout(addRowTimer)
    }
  }, [search.externalExpense, isEditing, editingLoading])

  useEffect(() => {
    if (isEditing || accountId || accounts.length === 0) return
    const defaultAccount = getDefaultPaymentAccount(paymentMethod, accounts)
    if (defaultAccount) setAccountId(String(defaultAccount.id))
  }, [accountId, accounts, isEditing, paymentMethod])

  function handlePaymentMethodChange(method: string) {
    setPaymentMethod(method)
    const defaultAccount = getDefaultPaymentAccount(method, accounts)
    setAccountId(defaultAccount ? String(defaultAccount.id) : '')
  }

  const isGst = invoiceType === 'gst'
  const numberingRes = useInvoiceNumbering()
  const nextNumber = useMemo(() => {
    const settings = numberingRes.data?.data
    return settings ? nextInvoiceNumber(settings, invoiceType) : '—'
  }, [numberingRes.data, invoiceType])

  const [addItemOpen, setAddItemOpen] = useState(false)
  const [productPickerOpen, setProductPickerOpen] = useState(false)
  const [productSearch, setProductSearch] = useState('')
  const [manualProductId, setManualProductId] = useState('')
  const [manualName, setManualName] = useState('')
  const [manualHsn, setManualHsn] = useState('')
  const [manualSlabs, setManualSlabs] = useState('')
  const [manualSqft, setManualSqft] = useState('')
  const [manualRate, setManualRate] = useState('')

  const manualProduct = manualProductId
    ? products.find((p: any) => p.id === Number(manualProductId))
    : undefined
  const manualUnits = variantUnits(manualProduct)
  const manualProductLabel = manualProduct
    ? formatProductVariantLabel(manualProduct.name ?? '', productVariant(manualProduct)?.attributes ?? [])
    : ''

  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase()
    const options = products.map((product: any) => {
      const variant = productVariant(product)
      const label = formatProductVariantLabel(product?.name ?? '', variant?.attributes ?? [])
      return { product, id: String(product.id), label }
    })
    if (!query) return options
    return options.filter(({ product, label }) =>
      `${label} ${product.name ?? ''} ${productVariant(product)?.skuCode ?? ''}`.toLowerCase().includes(query),
    )
  }, [products, productSearch])

  const [customerOpen, setCustomerOpen] = useState(false)
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false)
  const [customerSearch, setCustomerSearch] = useState('')
  const [newCustomerName, setNewCustomerName] = useState('')
  const [newCustomerMobile, setNewCustomerMobile] = useState('')
  const [newCustomerAddress, setNewCustomerAddress] = useState('')
  const [editMobile, setEditMobile] = useState('')
  const [editAddress, setEditAddress] = useState('')

  const filteredCustomers = useMemo(() => {
    const query = customerSearch.trim().toLowerCase()
    if (!query) return customers.slice(0, 5)
    return customers
      .filter((c: any) => `${c.name ?? ''} ${c.mobile ?? ''}`.toLowerCase().includes(query))
      .slice(0, 5)
  }, [customers, customerSearch])

  useEffect(() => {
    const query = customerSearch.trim().replace(/\D/g, '')
    if (!customerPickerOpen || !/^\d{6,15}$/.test(query)) return
    const exact = customers.find((customer: any) =>
      String(customer.mobile ?? '').replace(/\D/g, '') === query,
    )
    if (!exact) return
    setCustomerId(Number(exact.id))
    setCustomerPickerOpen(false)
    setCustomerSearch('')
  }, [customerSearch, customerPickerOpen, customers])

  const exactPhoneCustomer = useMemo(() => {
    const query = customerSearch.trim().replace(/\D/g, '')
    if (!/^\d{6,15}$/.test(query)) return null
    return customers.find((customer: any) =>
      String(customer.mobile ?? '').replace(/\D/g, '') === query,
    ) ?? null
  }, [customerSearch, customers])

  const [transportOpen, setTransportOpen] = useState(false)
  const [newTransportName, setNewTransportName] = useState('')
  const [newTransportMobile, setNewTransportMobile] = useState('')
  const [newTransportVehicle, setNewTransportVehicle] = useState('')

  const prefilledMeasurement = useRef<string | null>(null)
  const contactSeed = useRef('')
  const gstSeedCustomer = useRef<number | null>(null)

  useEffect(() => {
    if (!customer || gstSeedCustomer.current === customer.id) return
    gstSeedCustomer.current = customer.id
    setGstNumber(customer.gstNumber ?? '')
  }, [customer])

  useEffect(() => {
    const key = `${customerId ?? ''}-${measurement?.id ?? ''}`
    if (contactSeed.current === key) return
    if (customerId && !customer) return
    contactSeed.current = key
    setEditMobile(customer?.mobile || measurement?.phone || '')
    setEditAddress(customer?.address || measurement?.address || '')
  }, [customerId, customer, measurement])

  useEffect(() => {
    if (!measurement || !productsRes) return
    if (prefilledMeasurement.current === String(measurement.id)) return
    prefilledMeasurement.current = String(measurement.id)

    const productMap = new Map<number, any>(products.map((p: any) => [p.id, p]))
    const groups = new Map<number, { name: string; slabCount: number; sqft: number }>()

    for (const slab of measurement.slabs ?? []) {
      const productId = Number(slab.productId)
      const existing = groups.get(productId) ?? {
        name: slab.product?.name ?? productMap.get(productId)?.name ?? `Product #${productId}`,
        slabCount: 0,
        sqft: 0,
      }
      existing.slabCount += 1
      existing.sqft += Number(slab.area ?? 0)
      groups.set(productId, existing)
    }

    setLines(
      Array.from(groups.entries()).map(([productId, group]) => {
        const product = productMap.get(productId)
        return {
          key: makeKey(),
          productId,
          ...variantUnits(product),
          name: group.name,
          slabCount: group.slabCount,
          sqft: roundInvoiceSqft(group.sqft),
          rate: productRate(product),
          isLoadingApplicable: true,
        }
      }),
    )
  }, [measurement, productsRes, products])

  const seededInvoiceRef = useRef<number | null>(null)

  useEffect(() => {
    if (!isEditing || !editingInvoice || !invoiceId) return
    if (seededInvoiceRef.current === invoiceId) return
    // Wait for the product catalogue so invoice lines can be mapped back to products.
    if (!productsRes) return
    seededInvoiceRef.current = invoiceId

    const inv = editingInvoice
    const seededCustomerId = Number(inv.customerId ?? inv.customer?.id) || null
    setCustomerId(seededCustomerId)
    gstSeedCustomer.current = seededCustomerId
    setInvoiceType(inv.invoiceType === 'gst' ? 'gst' : 'normal')
    setInvoiceNumberInput(inv.invoiceNumber ?? '')
    setInvoiceDate(toInvoiceDateInput(inv.invoiceDate))
    setGstNumber(inv.gstNumber ?? '')
    setIsHalfGst(Boolean(inv.isHalfGst))
    setLoadingRate(inv.loadingRate != null ? String(inv.loadingRate) : '0')
    setLoadingAmountInput(inv.loadingAdjustment != null ? String(inv.loadingAdjustment) : '')
    setLoadingAmountTouched(inv.loadingAdjustment != null)
    setReceivedAmount(inv.receivedAmount != null ? String(inv.receivedAmount) : '')
    setPaymentMethod(inv.paymentMethod ?? 'Cash')
    setAccountId(inv.accountId != null ? String(inv.accountId) : '')
    setRemarks(inv.remarks ?? '')

    const transport = inv.invoiceTransports?.[0]
    if (transport) {
      setTransportEnabled(true)
      setTransportProviderId(String(transport.transportProviderId))
      setTransportVehicleNumber(
        transport.vehicleNumber || transport.transportProvider?.vehicleNumber || '',
      )
      setTransportAmount(transport.amount != null ? String(transport.amount) : '')
    } else {
      setTransportEnabled(false)
      setTransportProviderId('')
      setTransportVehicleNumber('')
      setTransportAmount('')
    }

    setLines(
      (inv.items ?? [])
        .filter((item: any) => (item.itemType ?? 'PRODUCT') !== 'SERVICE')
        .map((item: any) => {
        const variantId = item.productVariantId ?? item.productVariant?.id
        const product = variantId
          ? products.find((candidate: any) =>
              candidate.variants?.some((variant: any) => variant.id === variantId),
            )
          : undefined
        return {
          key: makeKey(),
          productId: product?.id,
          productVariantId: variantId ?? undefined,
          name: item.description ?? product?.name ?? '',
          hsnCode: item.hsnCode ?? product?.hsnCode ?? '',
          unitId: item.unitId ?? undefined,
          unitCode: item.unit?.code ?? '',
          unitName: item.unit?.name ?? '',
          secondaryUnitId: item.secondaryUnitId ?? undefined,
          secondaryUnitCode: item.secondaryUnit?.code ?? '',
          secondaryUnitName: item.secondaryUnit?.name ?? '',
          slabCount: Number(item.slabCount ?? 0),
          sqft: Number(item.qty ?? 0),
          rate: Number(item.rate ?? 0),
          isLoadingApplicable: item.isLoadingApplicable !== false,
        }
      }),
    )
    const passThroughItems = (inv.items ?? []).filter((item: any) =>
      (item.itemType === 'SERVICE' && item.remarks === 'INVOICE_PASS_THROUGH'))
    setPassThroughExpenses((inv.expenses ?? []).map((expense: any, index: number) => {
      const matchingItem = passThroughItems[index]
      return {
        key: makeKey(),
        description: expense.remarks?.replace('Invoice pass-through: ', '') || matchingItem?.description || '',
        vendorName: expense.vendorName || '',
        costAmount: expense.amount != null ? String(expense.amount) : '',
        customerCharge: matchingItem?.amount != null ? String(matchingItem.amount) : '',
        isPaid: Boolean(expense.isPaid),
        paymentMode: expense.paymentMode || '',
        accountId: expense.accountId != null ? String(expense.accountId) : '',
      }
    }))
  }, [isEditing, editingInvoice, invoiceId, productsRes, products])

  const totals = useMemo(() => {
    const subtotal = round2(lines.reduce((sum, line) => sum + line.sqft * line.rate, 0))
    const loadingSqft = lines
      .filter((line) => line.isLoadingApplicable)
      .reduce((sum, line) => sum + line.sqft, 0)
    const loadingAutoAmount = round2((Number(loadingRate) || 0) * loadingSqft)
    const loadingAmount = loadingAmountTouched
      ? round2(Number(loadingAmountInput) || 0)
      : loadingAutoAmount
    const transportCharge = transportEnabled ? Number(transportAmount) || 0 : 0
    const passThroughCharge = round2(passThroughExpenses.reduce(
      (sum, expense) => sum + (Number(expense.customerCharge) || 0),
      0,
    ))
    const totalBeforeTax = round2(subtotal + loadingAmount + transportCharge + passThroughCharge)
    const gstPercent = 18
    // GST is charged on the product value only, not on loading or transport.
    const taxableAmount = isGst ? round2(isHalfGst ? subtotal / 2 : subtotal) : 0
    const cgstAmount = round2(taxableAmount * 0.09)
    const sgstAmount = round2(taxableAmount * 0.09)
    const totalTaxAmount = round2(cgstAmount + sgstAmount)
    const totalBeforeRound = round2(totalBeforeTax + totalTaxAmount)
    const roundOffAmount = round2(Math.ceil(totalBeforeRound) - totalBeforeRound)
    const grandTotal = round2(totalBeforeRound + roundOffAmount)
    const received = round2(Number(receivedAmount) || 0)
    const balanceAmount = round2(grandTotal - received)
    const paymentStatus = received <= 0 ? 'PENDING' : balanceAmount <= 0.01 ? 'PAID' : 'PARTIAL_PAID'
    const totalSlabs = lines.reduce((sum, line) => sum + line.slabCount, 0)
    const totalSqft = round2(lines.reduce((sum, line) => sum + line.sqft, 0))

    return {
      subtotal,
      loadingSqft: round2(loadingSqft),
      loadingAutoAmount,
      loadingAmount,
      transportCharge,
      passThroughCharge,
      totalBeforeTax,
      gstPercent,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      totalTaxAmount,
      roundOffAmount,
      grandTotal,
      received,
      balanceAmount,
      paymentStatus,
      totalSlabs,
      totalSqft,
    }
  }, [lines, loadingRate, loadingAmountTouched, loadingAmountInput, transportEnabled, transportAmount, passThroughExpenses, isGst, isHalfGst, receivedAmount])

  const previewInvoice = useMemo(() => {
    const selectedTransport = transportEnabled
      ? transportProviders.find((provider: any) => provider.id === Number(transportProviderId))
      : undefined

    return {
      invoiceNumber: invoiceNumberInput.trim() || editingInvoice?.invoiceNumber || nextNumber,
      invoiceDate,
      invoiceType,
      gstNumber: isGst ? gstNumber.trim().toUpperCase() : undefined,
      isGst,
      isHalfGst,
      gstPercent: 18,
      subtotal: totals.subtotal,
      loadingRate: Number(loadingRate) || 0,
      loadingAmount: totals.loadingAmount,
      loadingAdjustment: loadingAmountTouched ? totals.loadingAmount : undefined,
      cgstAmount: totals.cgstAmount,
      sgstAmount: totals.sgstAmount,
      totalTaxAmount: totals.totalTaxAmount,
      roundOffAmount: totals.roundOffAmount,
      grandTotal: totals.grandTotal,
      receivedAmount: totals.received,
      balanceAmount: totals.balanceAmount,
      paymentMethod,
      remarks: remarks || undefined,
      discountAmount: 0,
      customer: selectedCustomer
        ? {
            ...selectedCustomer,
            mobile: editMobile,
            address: editAddress,
          }
        : {
            name: '—',
            mobile: editMobile,
            address: editAddress,
          },
      invoiceTransports: selectedTransport
        ? [{
            amount: totals.transportCharge,
            vehicleNumber:
              transportVehicleNumber.trim().toUpperCase() || selectedTransport.vehicleNumber || '',
            transportProvider: selectedTransport,
          }]
        : [],
      items: lines.map((line) => {
        const product = line.productId
          ? products.find((item: any) => item.id === line.productId)
          : undefined
        return {
          description: line.name,
          hsnCode: line.hsnCode || undefined,
          qty: line.sqft,
          slabCount: line.slabCount,
          rate: line.rate,
          amount: round2(line.sqft * line.rate),
          unitId: line.unitId,
          secondaryUnitId: line.secondaryUnitId,
          unit: line.unitCode || line.unitName
            ? { code: line.unitCode, name: line.unitName }
            : null,
          secondaryUnit: line.secondaryUnitCode || line.secondaryUnitName
            ? { code: line.secondaryUnitCode, name: line.secondaryUnitName }
            : null,
          isLoadingApplicable: line.isLoadingApplicable,
          productVariant: product
            ? {
                attributes:
                  product.variants?.find((variant: any) => variant.id === line.productVariantId)
                    ?.attributes ?? [],
                product: {
                  id: product.id,
                  name: product.name,
                  hsnCode: product.hsnCode,
                  category: product.category,
                },
              }
            : undefined,
        }
      }),
    }
  }, [
    nextNumber,
    editingInvoice,
    invoiceType,
    invoiceNumberInput,
    gstNumber,
    isGst,
    isHalfGst,
    totals,
    loadingRate,
    loadingAmountTouched,
    paymentMethod,
    remarks,
    selectedCustomer,
    editMobile,
    editAddress,
    transportEnabled,
    transportProviderId,
    transportVehicleNumber,
    transportProviders,
    lines,
    products,
  ])

  function updateLine(key: string, patch: Partial<InvoiceLine>) {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)))
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((line) => line.key !== key))
  }

  function resetManualForm() {
    setManualProductId('')
    setManualName('')
    setManualHsn('')
    setManualSlabs('')
    setManualSqft('')
    setManualRate('')
  }

  function handleManualProductChange(value: string) {
    setManualProductId(value)
    const product = products.find((p: any) => p.id === Number(value))
    if (product) {
      setManualName(product.name)
      setManualRate(productRate(product) ? String(productRate(product)) : '')
      setManualHsn(product.hsnCode ?? '')
    }
  }

  function addManualItem() {
    const name = manualName.trim()
    const sqft = roundInvoiceSqft(Number(manualSqft) || 0)
    if (!name || sqft <= 0) return

    const product = manualProductId
      ? products.find((p: any) => p.id === Number(manualProductId))
      : undefined
    setLines((prev) => [
      ...prev,
      {
        key: makeKey(),
        productId: manualProductId ? Number(manualProductId) : undefined,
        ...variantUnits(product),
        name,
        hsnCode: manualHsn.trim() || product?.hsnCode || undefined,
        slabCount: Number(manualSlabs) || 0,
        sqft,
        rate: Number(manualRate) || 0,
        isLoadingApplicable: true,
      },
    ])
    setAddItemOpen(false)
    resetManualForm()
  }

  async function saveCustomer() {
    const name = newCustomerName.trim()
    if (!name) return
    const res: any = await createCustomer.mutateAsync({
      name,
      mobile: newCustomerMobile.trim() || undefined,
      address: newCustomerAddress.trim() || undefined,
    })
    if (res?.data?.id) setCustomerId(Number(res.data.id))
    setCustomerOpen(false)
    setCustomerSearch('')
    setNewCustomerName('')
    setNewCustomerMobile('')
    setNewCustomerAddress('')
  }

  async function saveTransportProvider() {
    const name = newTransportName.trim()
    if (!name) return
    const res: any = await createTransport.mutateAsync({
      name,
      mobile: newTransportMobile.trim() || undefined,
      vehicleNumber: newTransportVehicle.trim() || undefined,
    })
    if (res?.data?.id) setTransportProviderId(String(res.data.id))
    setTransportVehicleNumber(newTransportVehicle.trim().toUpperCase())
    setTransportOpen(false)
    setNewTransportName('')
    setNewTransportMobile('')
    setNewTransportVehicle('')
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!customerId) {
      alert('Please select or add a customer')
      return
    }
    if (!isInvoiceDateInputValid(invoiceDate)) {
      alert('Please select a valid invoice date')
      return
    }
    if (lines.length === 0) {
      alert('Please add at least one product')
      return
    }
    if (transportEnabled && !transportProviderId) {
      alert('Please select a transport provider')
      return
    }
    if (isGst && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstNumber.trim().toUpperCase())) {
      alert('Enter a valid 15-character GSTIN for GST invoices')
      return
    }

    if (customer) {
      const data: { mobile?: string; address?: string } = {}
      if (editMobile.trim() !== (customer.mobile || '')) data.mobile = editMobile.trim()
      if (editAddress.trim() !== (customer.address || '')) data.address = editAddress.trim()
      if (Object.keys(data).length > 0) {
        try {
          await updateCustomer.mutateAsync({ id: Number(customer.id), data })
        } catch (error: any) {
          alert(error?.message || 'Failed to update customer details')
          return
        }
      }
    }

    const passThroughItems = passThroughExpenses
      .filter((expense) => expense.description.trim() && Number(expense.customerCharge) > 0)
      .map((expense) => ({
        itemType: 'SERVICE',
        description: expense.description.trim(),
        hsnCode: undefined,
        qty: 1,
        slabCount: undefined,
        isLoadingApplicable: false,
        rate: round2(Number(expense.customerCharge)),
        amount: round2(Number(expense.customerCharge)),
        remarks: 'INVOICE_PASS_THROUGH',
      }))
    const payload = {
      customerId,
      invoiceNumber: invoiceNumberInput.trim() || undefined,
      invoiceDate,
      invoiceType,
      gstNumber: isGst ? gstNumber.trim().toUpperCase() : undefined,
      isGst,
      isHalfGst,
      gstPercent: 18,
      loadingRate: Number(loadingRate) || 0,
      loadingAdjustment: loadingAmountTouched ? totals.loadingAmount : null,
      receivedAmount: totals.received,
      paymentMethod,
      accountId: accountId ? Number(accountId) : undefined,
      remarks: remarks || undefined,
      invoiceExpenses: passThroughExpenses
        .filter((expense) => expense.description.trim() && Number(expense.costAmount) > 0)
        .map((expense) => ({
          description: expense.description.trim(),
          vendorName: expense.vendorName.trim() || undefined,
          costAmount: round2(Number(expense.costAmount)),
          customerCharge: round2(Number(expense.customerCharge)),
          isPaid: expense.isPaid,
          paymentMode: expense.paymentMode || undefined,
          accountId: expense.accountId ? Number(expense.accountId) : undefined,
        })),
      items: [
        ...lines.map((line) => ({
        itemType: 'PRODUCT',
        productVariantId: line.productVariantId,
        unitId: line.unitId,
        secondaryUnitId: line.secondaryUnitId,
        description: line.name,
        hsnCode: line.hsnCode?.trim() || undefined,
        qty: line.sqft,
        slabCount: line.slabCount,
        isLoadingApplicable: line.isLoadingApplicable,
        rate: line.rate,
        amount: round2(line.sqft * line.rate),
        })),
        ...passThroughItems,
      ],
    }

    const transportPayload =
      transportEnabled && transportProviderId
        ? {
            transportProviderId: Number(transportProviderId),
            vehicleNumber: transportVehicleNumber.trim().toUpperCase() || undefined,
            amount: Number(transportAmount) || 0,
          }
        : undefined

    if (isEditing && invoiceId) {
      editInvoice.mutate(
        {
          id: invoiceId,
          data: {
            ...payload,
            transport: transportPayload ?? null,
          },
        },
        {
          onSuccess: () => {
            navigate({ to: '/invoices/$id', params: { id: String(invoiceId) } })
          },
          onError: (err: any) => alert(err?.message || 'Failed to update invoice'),
        },
      )
      return
    }

    createInvoice.mutate(
      {
        ...payload,
        transport: transportPayload,
      } as any,
      {
        onSuccess: (res: any) => {
          navigate({ to: '/invoices/$id', params: { id: String(res.data.id) } })
        },
        onError: (err: any) => alert(err?.message || 'Failed to create invoice'),
      },
    )
  }

  const statusLabel =
    totals.paymentStatus === 'PAID'
      ? 'Fully Paid'
      : totals.paymentStatus === 'PARTIAL_PAID'
        ? 'Partially Paid'
        : 'Yet to Pay'

  if (isEditing && authLoading) return <PageLoading />

  if (isEditing && !canEditSavedInvoice) {
    return (
      <PageLayout title="Not allowed" description="Admin access required">
        <div className="text-sm text-muted-foreground">
          Only admins and super admins can edit a saved invoice.
        </div>
      </PageLayout>
    )
  }

  if (isEditing && editingLoading) return <PageLoading />

  if (isEditing && !editingInvoice) {
    return (
      <PageLayout title="Not Found" description="Invoice not found">
        <div className="text-sm text-muted-foreground">This invoice does not exist.</div>
      </PageLayout>
    )
  }

  return (
    <PageLayout
      title={isEditing ? `Edit Invoice ${editingInvoice?.invoiceNumber ?? ''}`.trim() : 'Create Invoice'}
      description={
        measurement
          ? `Converted from measurement ${measurement.measurementNumber}`
          : isEditing
            ? `Update invoice ${editingInvoice?.invoiceNumber ?? ''}`.trim()
            : 'Create a sales invoice'
      }
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            navigate(
              isEditing && invoiceId
                ? { to: '/invoices/$id', params: { id: String(invoiceId) } }
                : { to: '/invoices' },
            )
          }
          className="rounded-lg"
        >
          <ArrowLeft className="mr-1.5 size-4" /> Back
        </Button>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Card className="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="invoice-type" className="text-sm font-semibold">Invoice Type</Label>
              <Select value={invoiceType} onValueChange={(value) => setInvoiceType(value as InvoiceNumberScope)}>
                <SelectTrigger id="invoice-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal">Normal (Non-GST)</SelectItem>
                  <SelectItem value="gst">GST</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-number-preview" className="text-sm font-semibold">
                {isEditing ? 'Invoice number' : 'Invoice number (preview)'}
              </Label>
              <Input
                id="invoice-number-preview"
                value={invoiceNumberInput.trim() || editingInvoice?.invoiceNumber || nextNumber}
                onChange={(e) => setInvoiceNumberInput(e.target.value)}
                placeholder={nextNumber}
                className="border-primary/40 font-mono font-semibold"
              />
              <p className="text-xs text-muted-foreground">
                {isEditing
                  ? 'The invoice number can be edited. It must be unique.'
                  : 'Edit to use your own invoice number, or leave it to follow the selected sequence when saved.'}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-date" className="text-sm font-semibold">Invoice Date</Label>
              <Input
                id="invoice-date"
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                required
              />
              <p className="text-xs text-muted-foreground">
                Defaults to today. Select any date for the invoice.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-customer" className="text-sm font-semibold">Customer</Label>
              <Popover open={customerPickerOpen} onOpenChange={setCustomerPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    id="invoice-customer"
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={customerPickerOpen}
                    className={cn('w-full justify-between font-normal', !customerId && 'text-muted-foreground')}
                    onClick={() => setCustomerSearch('')}
                  >
                    <span className="truncate">
                      {selectedCustomer
                        ? `${selectedCustomer.name}${selectedCustomer.mobile ? ` · ${selectedCustomer.mobile}` : ''}`
                        : 'Select customer'}
                    </span>
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
                  <Command shouldFilter={false}>
                    <CommandInput
                      placeholder="Search customer..."
                      value={customerSearch}
                      onValueChange={setCustomerSearch}
                    />
                    <CommandList>
                      {filteredCustomers.length === 0 ? (
                        <div className="py-6 text-center text-sm text-muted-foreground">No matching customer.</div>
                      ) : (
                        <CommandGroup heading="Customers">
                          {filteredCustomers.map((c: any) => (
                            <CommandItem
                              key={c.id}
                              value={String(c.id)}
                              onSelect={() => {
                                setCustomerId(Number(c.id))
                                setCustomerPickerOpen(false)
                                setCustomerSearch('')
                              }}
                            >
                              <Check className={cn('mr-2 size-4', customerId === c.id ? 'opacity-100' : 'opacity-0')} />
                              <span className="truncate">{c.name}{c.mobile ? ` · ${c.mobile}` : ''}</span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      )}
                      {!exactPhoneCustomer && (
                        <>
                          <CommandSeparator />
                          <CommandGroup>
                            <CommandItem
                              value="create-new-customer"
                              onSelect={() => {
                                setNewCustomerName(/^\d{6,15}$/.test(customerSearch.trim()) ? '' : customerSearch.trim())
                                setNewCustomerMobile(/^\d{6,15}$/.test(customerSearch.trim()) ? customerSearch.trim() : '')
                                setCustomerSearch('')
                                setCustomerPickerOpen(false)
                                setCustomerOpen(true)
                              }}
                            >
                              <UserPlus className="mr-2 size-4" />
                              Create new customer
                            </CommandItem>
                          </CommandGroup>
                        </>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-phone" className="text-sm font-semibold">Phone</Label>
              <Input
                id="invoice-phone"
                value={editMobile}
                onChange={(e) => {
                  const mobile = e.target.value
                  setEditMobile(mobile)
                  const digits = mobile.replace(/\D/g, '')
                  if (/^\d{6,15}$/.test(digits)) {
                    const existing = customers.find((customer: any) =>
                      String(customer.mobile ?? '').replace(/\D/g, '') === digits,
                    )
                    if (existing) setCustomerId(Number(existing.id))
                  }
                }}
                placeholder="Enter phone number"
              />
              {!customerId && /^\d{6,15}$/.test(editMobile.replace(/\D/g, '')) && (
                <Button
                  type="button"
                  variant="link"
                  className="h-auto justify-start px-0 text-xs"
                  onClick={() => {
                    setNewCustomerName('')
                    setNewCustomerMobile(editMobile)
                    setCustomerOpen(true)
                  }}
                >
                  <UserPlus className="mr-1 size-3.5" /> Create customer for this phone
                </Button>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-address" className="text-sm font-semibold">Address</Label>
              <Input
                id="invoice-address"
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                placeholder="Enter address"
                disabled={!customerId}
              />
            </div>
          </div>
          {measurement && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-lg bg-muted/30 px-3 py-2 text-sm">
              <span>Measurement: <strong className="font-mono">{measurement.measurementNumber}</strong></span>
              <span>Total units: <strong>{totals.totalSqft.toFixed(2)}</strong></span>
              <span>Total secondary: <strong>{totals.totalSlabs}</strong></span>
            </div>
          )}
        </Card>

        <Card className="p-0 overflow-hidden">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div>
              <h3 className="text-base font-semibold">Products</h3>
              <p className="text-xs text-muted-foreground">
                Price is editable per product. Loading applies only to checked products.
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setAddItemOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Add Product
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow className="bg-muted/20">
                <TableHead className="text-xs font-medium">Product / Granite</TableHead>
                <TableHead className="w-40 text-xs font-medium text-right">Unit</TableHead>
                <TableHead className="w-36 text-xs font-medium text-right">Secondary Unit</TableHead>
                <TableHead className="w-32 text-xs font-medium text-right">Rate (₹)</TableHead>
                <TableHead className="w-32 text-xs font-medium text-right">Total Amount</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-sm text-muted-foreground">
                    Add a product or convert a measurement to start.
                  </TableCell>
                </TableRow>
              ) : (
                lines.map((line) => (
                  <TableRow key={line.key}>
                    <TableCell>
                      <div className="font-medium">{line.name}</div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <label className="text-xs text-muted-foreground shrink-0">HSN</label>
                        <Input
                          value={line.hsnCode ?? ''}
                          onChange={(e) => updateLine(line.key, { hsnCode: e.target.value })}
                          placeholder="HSN code"
                          className="h-7 w-28 text-xs font-mono"
                        />
                      </div>
                      <label className="mt-1 flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                        <Checkbox
                          checked={line.isLoadingApplicable}
                          onCheckedChange={(checked) =>
                            updateLine(line.key, { isLoadingApplicable: checked === true })
                          }
                        />
                        Add loading/unloading
                      </label>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          value={line.sqft || ''}
                          onChange={(e) => updateLine(line.key, { sqft: Number(e.target.value) || 0 })}
                          onFocus={(e) => e.target.select()}
                          className="h-8 w-24 text-right font-mono"
                        />
                        {line.unitCode && (
                          <span className="text-xs text-muted-foreground">{line.unitCode}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      {line.secondaryUnitId ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <Input
                            type="number"
                            inputMode="numeric"
                            min="0"
                            step="1"
                            value={line.slabCount || ''}
                            onChange={(e) =>
                              updateLine(line.key, { slabCount: Number(e.target.value) || 0 })
                            }
                            onFocus={(e) => e.target.select()}
                            className="h-8 w-20 text-right font-mono"
                          />
                          {line.secondaryUnitCode && (
                            <span className="text-xs text-muted-foreground">
                              {line.secondaryUnitCode}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.rate || ''}
                        onChange={(e) => updateLine(line.key, { rate: Number(e.target.value) || 0 })}
                        className="h-8 text-right"
                      />
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold">
                      {round2(line.sqft * line.rate).toFixed(2)}
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground/60 hover:text-destructive"
                        onClick={() => removeLine(line.key)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card className="p-4 space-y-4">
            <h3 className="text-base font-semibold">Charges</h3>
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Loading / Unloading (₹ per unit)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={loadingRate}
                onChange={(e) => setLoadingRate(e.target.value)}
                className="max-w-40"
              />
              <p className="text-xs text-muted-foreground">
                {totals.loadingSqft.toFixed(2)} units selected · auto ₹{totals.loadingAutoAmount.toFixed(2)}
              </p>
            </div>

            <div className="space-y-2 border-t pt-3">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="loading-amount" className="text-sm font-semibold">
                  Manual Loading / Unloading Adjustment (₹)
                </Label>
                {loadingAmountTouched && (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary underline-offset-2 hover:underline"
                    onClick={() => {
                      setLoadingAmountInput('')
                      setLoadingAmountTouched(false)
                    }}
                  >
                    Use auto
                  </button>
                )}
              </div>
              <Input
                id="loading-amount"
                type="number"
                min="0"
                step="0.01"
                value={
                  loadingAmountTouched
                    ? loadingAmountInput
                    : String(totals.loadingAutoAmount)
                }
                onChange={(e) => {
                  setLoadingAmountInput(e.target.value)
                  setLoadingAmountTouched(true)
                }}
                placeholder="0"
                className="max-w-40"
              />
              <p className="text-xs text-muted-foreground">
                Pre-filled with the auto-calculated amount. Edit it to set the overall
                loading/unloading charge — useful for combined products that can't be charged per
                unit.
              </p>
            </div>

            <div className="space-y-3 border-t pt-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                <Checkbox checked={transportEnabled} onCheckedChange={(checked) => setTransportEnabled(checked === true)} />
                <Truck className="size-4" /> Add transport charge
              </label>
              {transportEnabled && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Transport Provider</Label>
                    <Select
                      value={transportProviderId}
                      onValueChange={(value) => {
                        if (value === '__add__') {
                          setTransportOpen(true)
                          return
                        }
                        setTransportProviderId(value)
                        const provider = transportProviders.find(
                          (item: any) => String(item.id) === value,
                        )
                        setTransportVehicleNumber(provider?.vehicleNumber || '')
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select provider" />
                      </SelectTrigger>
                      <SelectContent>
                        {transportProviders.map((provider: any) => (
                          <SelectItem key={provider.id} value={String(provider.id)}>
                            {provider.name}
                            {provider.vehicleNumber ? ` · ${provider.vehicleNumber}` : ''}
                          </SelectItem>
                        ))}
                        <SelectItem value="__add__">+ Add new provider</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Vehicle Number</Label>
                    <Input
                      value={transportVehicleNumber}
                      onChange={(e) => setTransportVehicleNumber(e.target.value.toUpperCase())}
                      placeholder="e.g. TN 01 AB 1234"
                      className="font-mono uppercase"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Transport Charge (₹)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={transportAmount}
                      onChange={(e) => setTransportAmount(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                </div>
              )}
            </div>

            <div id="external-pass-through-expenses" className="space-y-3 border-t pt-3 scroll-mt-24">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label className="text-sm font-semibold">External / Pass-Through Purchases</Label>
                  <p className="text-xs text-muted-foreground">Track items bought elsewhere and billed to this invoice customer.</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPassThroughExpenses((current) => [
                    ...current,
                    {
                      key: makeKey(),
                      description: '',
                      vendorName: '',
                      costAmount: '',
                      customerCharge: '',
                      isPaid: false,
                      paymentMode: '',
                      accountId: '',
                    },
                  ])}
                >
                  <Plus className="mr-1 size-4" /> Add expense
                </Button>
              </div>
              {passThroughExpenses.map((expense, index) => (
                <div key={expense.key} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Description / Item</Label>
                    <Input
                      value={expense.description}
                      onChange={(event) => setPassThroughExpenses((current) => current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, description: event.target.value } : item))}
                      placeholder="e.g. Kadapa"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Vendor / Store</Label>
                    <Input
                      value={expense.vendorName}
                      onChange={(event) => setPassThroughExpenses((current) => current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, vendorName: event.target.value } : item))}
                      placeholder="Other shop name"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Our cost (₹)</Label>
                    <Input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={expense.costAmount}
                      onChange={(event) => setPassThroughExpenses((current) => current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, costAmount: event.target.value } : item))}
                      placeholder="45"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Customer charge (₹)</Label>
                    <Input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={expense.customerCharge}
                      onChange={(event) => setPassThroughExpenses((current) => current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, customerCharge: event.target.value } : item))}
                      placeholder="55"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs sm:col-span-2">
                    <Checkbox
                      checked={expense.isPaid}
                      onCheckedChange={(checked) => setPassThroughExpenses((current) => current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, isPaid: checked === true } : item))}
                    />
                    Cost paid
                  </label>
                  {expense.isPaid && (
                    <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Payment mode</Label>
                        <Input
                          value={expense.paymentMode}
                          onChange={(event) => setPassThroughExpenses((current) => current.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, paymentMode: event.target.value } : item))}
                          placeholder="Cash / UPI"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Account</Label>
                        <Select
                          value={expense.accountId}
                          onValueChange={(value) => setPassThroughExpenses((current) => current.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, accountId: value } : item))}
                        >
                          <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                          <SelectContent>
                            {(accounts as any[]).map((account: any) => (
                              <SelectItem key={account.id} value={String(account.id)}>{account.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="justify-self-end text-destructive sm:col-span-2"
                    onClick={() => setPassThroughExpenses((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  >
                    <Trash2 className="mr-1 size-4" /> Remove
                  </Button>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4 space-y-4">
            <div>
              <h3 className="text-base font-semibold">GST</h3>
              <p className="text-xs text-muted-foreground">
                {isGst
                  ? 'GSTIN and tax breakdown are required on GST invoices.'
                  : 'Not applicable to Normal (Non-GST) invoices.'}
              </p>
            </div>
            {isGst && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="invoice-gstin" className="text-sm font-semibold">GSTIN</Label>
                  <Input
                    id="invoice-gstin"
                    required
                    maxLength={15}
                    className="uppercase font-mono"
                    placeholder="15-character GSTIN"
                    value={gstNumber}
                    onChange={(event) => setGstNumber(event.target.value.toUpperCase())}
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={isHalfGst}
                    onCheckedChange={(checked) => setIsHalfGst(checked === true)}
                  />
                  Half GST (apply 18% on 50% of bill)
                </label>
                <div className="space-y-1.5 rounded-lg bg-muted/30 p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">GST taxable amount</span>
                    <span className="font-mono">₹{totals.taxableAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">CGST @ 9%</span>
                    <span className="font-mono">₹{totals.cgstAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">SGST @ 9%</span>
                    <span className="font-mono">₹{totals.sgstAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>Total GST</span>
                    <span className="font-mono">₹{totals.totalTaxAmount.toFixed(2)}</span>
                  </div>
                </div>
              </>
            )}
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Payment</h3>
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{statusLabel}</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Received Amount (₹)</Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={receivedAmount}
                    onChange={(e) => setReceivedAmount(e.target.value)}
                    placeholder="0"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setReceivedAmount(String(totals.grandTotal))}
                  >
                    Full
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Payment Method</Label>
                <Select value={paymentMethod} onValueChange={handlePaymentMethodChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((method) => (
                      <SelectItem key={method.value} value={method.value}>{method.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Receive Into Account</Label>
                <Select value={accountId} onValueChange={setAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select account" />
                  </SelectTrigger>
                  <SelectContent>
                    {(accounts || []).map((acc: any) => (
                      <SelectItem key={acc.id} value={String(acc.id)}>
                        {acc.name} ({acc.type})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Auto-selected by payment method. Change it if needed.
                </p>
              </div>
            </div>
            <div className="flex justify-between border-t pt-2 text-sm">
              <span className="text-muted-foreground">Balance</span>
              <span className="font-mono font-semibold">₹{totals.balanceAmount.toFixed(2)}</span>
            </div>
          </Card>

          <Card className="p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Products subtotal</span>
              <span className="font-mono">₹{totals.subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Loading / unloading</span>
              <span className="font-mono">₹{totals.loadingAmount.toFixed(2)}</span>
            </div>
            {transportEnabled && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Transport</span>
                <span className="font-mono">₹{totals.transportCharge.toFixed(2)}</span>
              </div>
            )}
            {isGst && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">GST {isHalfGst ? '(half GST)' : ''}</span>
                <span className="font-mono">₹{totals.totalTaxAmount.toFixed(2)}</span>
              </div>
            )}
            {totals.roundOffAmount > 0.001 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Round Off</span>
                <span className="font-mono">+ ₹{totals.roundOffAmount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between border-t pt-2 text-base font-semibold">
              <span>Grand Total</span>
              <span className="font-mono">₹{totals.grandTotal.toFixed(2)}</span>
            </div>
            <div className="space-y-1.5 pt-2">
              <Label className="text-xs">Remarks</Label>
              <textarea
                className="flex min-h-[54px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional remarks"
              />
            </div>
          </Card>
        </div>

        <div className="flex justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              navigate(
                isEditing && invoiceId
                  ? { to: '/invoices/$id', params: { id: String(invoiceId) } }
                  : { to: '/invoices' },
              )
            }
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPreviewOpen(true)}
            disabled={!customerId || lines.length === 0}
            className="gap-1.5"
          >
            <Eye className="size-4" /> Preview PDF
          </Button>
          <Button
            type="submit"
            disabled={createInvoice.isPending || editInvoice.isPending}
            className="font-semibold"
          >
            {createInvoice.isPending || editInvoice.isPending ? (
              <><Loader2 className="mr-2 size-4 animate-spin" /> Saving...</>
            ) : (
              <><Save className="mr-2 size-4" /> {isEditing ? 'Save Changes' : 'Create Invoice'}</>
            )}
          </Button>
        </div>
      </form>

      <InvoicePdfPreviewDialog
        invoice={previewInvoice}
        open={previewOpen}
        onOpenChange={setPreviewOpen}
      />

      <Dialog open={addItemOpen} onOpenChange={setAddItemOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add Product</DialogTitle>
            <DialogDescription>Pick an existing product or enter a custom product.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Existing Product</Label>
              <Popover
                open={productPickerOpen}
                onOpenChange={(nextOpen) => {
                  setProductPickerOpen(nextOpen)
                  if (!nextOpen) setProductSearch('')
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={productPickerOpen}
                    className={cn('w-full justify-between font-normal', !manualProduct && 'text-muted-foreground')}
                    onClick={() => setProductSearch('')}
                  >
                    <span className="min-w-0 flex-1 text-left break-words">
                      {manualProduct ? manualProductLabel : 'Search product (optional)'}
                    </span>
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
                  <Command shouldFilter={false}>
                    <CommandInput
                      placeholder="Search product..."
                      value={productSearch}
                      onValueChange={setProductSearch}
                    />
                    <CommandList>
                      {filteredProducts.length === 0 ? (
                        <div className="py-6 text-center text-sm text-muted-foreground">No matching product.</div>
                      ) : (
                        <CommandGroup>
                          {filteredProducts.map(({ product, id, label }) => (
                            <CommandItem
                              key={product.id}
                              value={id}
                              onSelect={() => {
                                handleManualProductChange(id)
                                setProductPickerOpen(false)
                                setProductSearch('')
                              }}
                            >
                              <Check
                                className={cn(
                                  'mr-2 size-4 shrink-0',
                                  manualProductId === id ? 'opacity-100' : 'opacity-0',
                                )}
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 whitespace-normal break-words">{label}</span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Product Name</Label>
                <Input value={manualName} onChange={(e) => setManualName(e.target.value)} placeholder="Product / granite name" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">HSN Code (optional)</Label>
                <Input value={manualHsn} onChange={(e) => setManualHsn(e.target.value)} placeholder="e.g. 6802" />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Unit Qty{manualUnits.unitCode ? ` (${manualUnits.unitCode})` : ''}
                </Label>
                <Input type="number" min="0" step="0.01" value={manualSqft} onChange={(e) => setManualSqft(e.target.value)} placeholder="0" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Secondary Qty
                  {manualUnits.secondaryUnitCode ? ` (${manualUnits.secondaryUnitCode})` : ''}
                </Label>
                <Input type="number" min="0" value={manualSlabs} onChange={(e) => setManualSlabs(e.target.value)} placeholder="0" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Rate{manualUnits.unitCode ? ` / ${manualUnits.unitCode}` : ''}
                </Label>
                <Input type="number" min="0" step="0.01" value={manualRate} onChange={(e) => setManualRate(e.target.value)} placeholder="0" />
              </div>
            </div>
          </div>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => setAddItemOpen(false)}>Cancel</Button>
            <Button type="button" onClick={addManualItem} disabled={!manualName.trim() || Number(manualSqft) <= 0}>
              Add Product
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={customerOpen} onOpenChange={setCustomerOpen}>
        <DialogContent className="sm:max-w-md">
          <div className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>Add Customer</DialogTitle>
              <DialogDescription>Create a customer and use them on this invoice.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="new-customer-name" className="text-sm font-medium">Name *</Label>
                <Input
                  id="new-customer-name"
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder="Customer name"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="new-customer-phone" className="text-sm font-medium">Phone</Label>
                <Input
                  id="new-customer-phone"
                  value={newCustomerMobile}
                  onChange={(e) => setNewCustomerMobile(e.target.value)}
                  placeholder="Phone"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="new-customer-address" className="text-sm font-medium">Address</Label>
                <Input
                  id="new-customer-address"
                  value={newCustomerAddress}
                  onChange={(e) => setNewCustomerAddress(e.target.value)}
                  placeholder="Address"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCustomerOpen(false)}>Cancel</Button>
              <Button type="button" onClick={saveCustomer} disabled={!newCustomerName.trim() || createCustomer.isPending}>
                {createCustomer.isPending ? 'Saving...' : 'Save Customer'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={transportOpen} onOpenChange={setTransportOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Transport Provider</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Name *</Label>
              <Input value={newTransportName} onChange={(e) => setNewTransportName(e.target.value)} placeholder="Provider name" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Mobile</Label>
              <Input value={newTransportMobile} onChange={(e) => setNewTransportMobile(e.target.value)} placeholder="Mobile" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Vehicle Number</Label>
              <Input value={newTransportVehicle} onChange={(e) => setNewTransportVehicle(e.target.value.toUpperCase())} placeholder="Vehicle number" />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTransportOpen(false)}>Cancel</Button>
            <Button type="button" onClick={saveTransportProvider} disabled={!newTransportName.trim() || createTransport.isPending}>
              {createTransport.isPending ? 'Saving...' : 'Save Provider'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}
