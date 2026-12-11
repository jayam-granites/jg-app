import { useEffect, useState } from 'react'
import { FileText, ReceiptText, Truck } from 'lucide-react'
import { nextInvoiceNumber } from '@jg-app/shared'
import { Button } from '@/components/ui/button'
import { PdfPreviewDialog } from '@/components/ui/pdf-preview-dialog'
import { cn } from '@/lib/utils'
import { useInvoiceNumbering } from '../hooks/use-invoices'
import {
  buildInvoicePdf,
  buildOriginalBillPdf,
  buildTransportBillPdf,
  invoicePdfFilename,
} from '../lib/invoice-pdf'

type BillType = 'tax' | 'transport' | 'original'

const BILL_TYPES: { id: BillType; label: string; icon: typeof FileText }[] = [
  { id: 'original', label: 'Original Bill', icon: ReceiptText },
  { id: 'transport', label: 'Transport Bill', icon: Truck },
  { id: 'tax', label: 'Tax Invoice', icon: FileText },
]

function invoiceIsGst(invoice: any): boolean {
  return Boolean(invoice?.isGst) || invoice?.invoiceType === 'gst'
}

type InvoicePdfPreviewDialogProps = {
  invoice: any | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function InvoicePdfPreviewDialog({ invoice, open, onOpenChange }: InvoicePdfPreviewDialogProps) {
  const { data: numberingRes, isError: numberingError } = useInvoiceNumbering()
  const nextTaxInvoiceNumber = numberingRes?.data
    ? nextInvoiceNumber(numberingRes.data, 'gst')
    : undefined
  const isGst = invoiceIsGst(invoice)
  // GST invoices only print the Tax Invoice; non-GST bills use the adjusted copies.
  const billTypes = isGst
    ? BILL_TYPES.filter((type) => type.id === 'tax')
    : BILL_TYPES.filter((type) => type.id !== 'tax')
  const [billType, setBillType] = useState<BillType>('original')
  const [file, setFile] = useState<Blob | null>(null)
  const [error, setError] = useState<string | null>(null)

  const activeBillType = billTypes.some((type) => type.id === billType)
    ? billType
    : isGst
      ? 'tax'
      : 'original'

  useEffect(() => {
    if (!open || !invoice) return
    let cancelled = false
    setFile(null)
    setError(null)

    if (activeBillType === 'transport' && numberingError) {
      setError('Failed to load tax invoice numbering settings')
      return
    }
    let document: ReturnType<typeof buildInvoicePdf>
    if (activeBillType === 'transport') {
      if (!nextTaxInvoiceNumber) return
      document = buildTransportBillPdf(invoice, nextTaxInvoiceNumber)
    } else {
      document = activeBillType === 'original'
        ? buildOriginalBillPdf(invoice)
        : buildInvoicePdf(invoice)
    }

    void document
      .then((doc) => {
        if (!cancelled) setFile(doc.output('blob'))
      })
      .catch((buildError: unknown) => {
        if (!cancelled) {
          setError(buildError instanceof Error ? buildError.message : 'Failed to generate PDF preview')
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, invoice, activeBillType, nextTaxInvoiceNumber, numberingError])

  useEffect(() => {
    if (!open) return
    setBillType(isGst ? 'tax' : 'original')
  }, [open, isGst])

  const baseFilename = invoice ? invoicePdfFilename(invoice).replace(/\.pdf$/i, '') : 'invoice'
  const filename = activeBillType === 'transport'
    ? `${baseFilename.replace(/^Tax Invoice/, 'Transport Bill')}.pdf`
    : activeBillType === 'original'
      ? `${baseFilename.replace(/^Tax Invoice/, 'Original Bill')}.pdf`
      : `${baseFilename}.pdf`

  return (
    <PdfPreviewDialog
      open={open}
      onOpenChange={onOpenChange}
      file={error ? null : file}
      title={`PDF Bill Preview${invoice?.invoiceNumber ? ` · ${invoice.invoiceNumber}` : ''}`}
      filename={filename}
      error={error}
      toolbar={billTypes.map(({ id, label, icon: Icon }) => (
        <Button
          key={id}
          type="button"
          variant={activeBillType === id ? 'secondary' : 'ghost'}
          size="sm"
          className={cn('h-8 px-3 text-xs', activeBillType === id && 'font-semibold')}
          onClick={() => setBillType(id)}
        >
          <Icon className="mr-1.5 size-3.5" />
          {label}
        </Button>
      ))}
    />
  )
}
