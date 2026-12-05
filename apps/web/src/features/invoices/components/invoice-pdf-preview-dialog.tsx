import { useEffect, useState } from 'react'
import { FileText, ReceiptText, Truck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PdfPreviewDialog } from '@/components/ui/pdf-preview-dialog'
import { cn } from '@/lib/utils'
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

type InvoicePdfPreviewDialogProps = {
  invoice: any | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function InvoicePdfPreviewDialog({ invoice, open, onOpenChange }: InvoicePdfPreviewDialogProps) {
  const [billType, setBillType] = useState<BillType>('original')
  const [file, setFile] = useState<Blob | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !invoice) return
    let cancelled = false
    setFile(null)
    setError(null)

    const build = billType === 'transport'
      ? buildTransportBillPdf
      : billType === 'original'
        ? buildOriginalBillPdf
        : buildInvoicePdf

    void build(invoice)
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
  }, [open, invoice, billType])

  useEffect(() => {
    if (!open) setBillType('original')
  }, [open])

  const baseFilename = invoice ? invoicePdfFilename(invoice).replace(/\.pdf$/i, '') : 'invoice'
  const filename = billType === 'transport'
    ? `${baseFilename.replace(/^Tax Invoice/, 'Transport Bill')}.pdf`
    : billType === 'original'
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
      toolbar={BILL_TYPES.map(({ id, label, icon: Icon }) => (
        <Button
          key={id}
          type="button"
          variant={billType === id ? 'secondary' : 'ghost'}
          size="sm"
          className={cn('h-8 px-3 text-xs', billType === id && 'font-semibold')}
          onClick={() => setBillType(id)}
        >
          <Icon className="mr-1.5 size-3.5" />
          {label}
        </Button>
      ))}
    />
  )
}
