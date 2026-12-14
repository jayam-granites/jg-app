import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { generateUPIQR } from '@sk-py/upi-qr'
import { downloadPdf } from '@/lib/pdf'
import {
  COMPANY,
  CONTENT_WIDTH,
  INK,
  LINE,
  MARGIN,
  MUTED,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  SOFT,
  STRIPE,
  drawCompanyHeader,
  drawInfoColumns,
  finalizePdf,
  formatPdfDate,
  money,
  round2,
} from '@/lib/branded-pdf'

function numberToWords(value: number): string {
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ]
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

  function twoDigits(n: number): string {
    if (n < 20) return ones[n]
    const t = Math.floor(n / 10)
    const o = n % 10
    return `${tens[t]}${o ? `-${ones[o]}` : ''}`
  }

  function threeDigits(n: number): string {
    const h = Math.floor(n / 100)
    const rest = n % 100
    return [h ? `${ones[h]} Hundred` : '', rest ? twoDigits(rest) : ''].filter(Boolean).join(' ')
  }

  const rupees = Math.floor(Math.abs(value))
  const paise = Math.round((Math.abs(value) - rupees) * 100)

  if (rupees === 0 && paise === 0) return 'Zero Rupees Only'

  const parts: string[] = []
  let remaining = rupees
  const crore = Math.floor(remaining / 10000000)
  remaining %= 10000000
  const lakh = Math.floor(remaining / 100000)
  remaining %= 100000
  const thousand = Math.floor(remaining / 1000)
  remaining %= 1000

  if (crore) parts.push(`${threeDigits(crore)} Crore`)
  if (lakh) parts.push(`${threeDigits(lakh)} Lakh`)
  if (thousand) parts.push(`${threeDigits(thousand)} Thousand`)
  if (remaining) parts.push(threeDigits(remaining))

  let words = parts.join(' ').replace(/\s+/g, ' ').trim()
  if (rupees > 0) words += ' Rupees'
  if (paise > 0) words += `${words ? ' and ' : ''}${twoDigits(paise)} Paise`
  return `${words} Only`
}

function drawInfo(
  doc: jsPDF,
  inv: any,
  mode: 'invoice' | 'adjusted' | 'taxInvoice' | 'originalBill',
  startY: number,
) {
  const customer = inv.customer ?? {}
  const transport = inv.invoiceTransports?.[0]
  const vehicleNumber = transport?.vehicleNumber || transport?.transportProvider?.vehicleNumber || inv.vehicleNumber || ''
  const address = [customer.address, customer.city, customer.state, customer.pincode].filter(Boolean).join(', ')

  const invoiceRows: { label: string; value?: string | number | null; wrap?: boolean }[] = [
    { label: 'Invoice No:', value: inv.invoiceNumber },
    { label: 'Invoice Date:', value: formatPdfDate(inv.invoiceDate) },
  ]

  // Tax invoices are product + GST documents only; transport details belong on
  // the transport/original bills instead.
  if (mode === 'adjusted' && (transport || vehicleNumber)) {
    invoiceRows.push(
      { label: 'Transport Mode:', value: 'By Road' },
      { label: 'Vehicle No:', value: vehicleNumber || '-' },
    )
  }

  if (mode === 'originalBill' && transport) {
    const route = [transport.fromLocation, transport.toLocation].filter(Boolean).join(' to ')
    const transporter = [
      transport.transportProvider?.name,
      transport.transportProvider?.mobile,
    ].filter(Boolean).join(' - ')
    invoiceRows.push(
      { label: 'Transporter:', value: transporter || '-' },
      { label: 'Transport Date:', value: transport.transportDate ? formatPdfDate(transport.transportDate) : '-' },
      { label: 'Transport Mode:', value: 'By Road' },
      { label: 'Vehicle No:', value: vehicleNumber || '-' },
      ...(route ? [{ label: 'Route:', value: route }] : []),
      ...(transport.remarks ? [{ label: 'Transport Notes:', value: transport.remarks, wrap: true }] : []),
    )
  }

  if (mode !== 'invoice' && mode !== 'originalBill') {
    invoiceRows.push({
      label: 'Place of Supply:',
      value: mode === 'taxInvoice' ? customer.state || '—' : customer.state || customer.city || '-',
    })
  }

  const infoHeight = mode === 'originalBill'
    ? Math.max(38, 16 + invoiceRows.length * 5 + (transport?.remarks ? 5 : 0))
    : 38
  drawInfoColumns(
    doc,
    {
      title: 'Billed To',
      rows: [
        { label: 'Name:', value: customer.name },
        { label: 'Address:', value: address, wrap: true },
        ...(mode !== 'invoice' && mode !== 'originalBill'
          ? [{ label: 'Party GSTIN:', value: inv.gstNumber || customer.gstNumber || '—' }]
          : []),
        { label: 'Phone:', value: customer.mobile || customer.phone || inv.customerMobile || '-' },
      ],
    },
    { title: 'Invoice Details', rows: invoiceRows },
    startY,
    infoHeight,
    { left: 24, right: 24 },
  )
  return infoHeight
}

function drawSimpleCompanyHeader(doc: jsPDF): number {
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...INK)
  doc.text('Jayam Granites', PAGE_WIDTH / 2, 15, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.text('Avinashi - Tiruppur', PAGE_WIDTH / 2, 21, { align: 'center' })
  doc.setFontSize(7.4)
  doc.text(COMPANY.phones, PAGE_WIDTH / 2, 25.5, { align: 'center' })
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.8)
  doc.line(MARGIN, 30, PAGE_WIDTH - MARGIN, 30)
  doc.setTextColor(0, 0, 0)
  return 35
}

async function drawBankAndTerms(
  doc: jsPDF,
  startY: number,
  showBank: boolean,
  payment?: { amount: number; invoiceNumber: string },
  showTerms = true,
) {
  let y = startY
  if (y > 235) {
    doc.addPage()
    y = 24
  }

  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.3)

  const termsText =
    'Goods once sold will not be taken back. Subject to Tiruppur jurisdiction. Payment as per agreed terms.'

  if (showBank) {
    const qr =
      payment && Number.isFinite(payment.amount) && payment.amount > 0
        ? (await generateUPIQR({
            payeeVPA: COMPANY.upiVpa,
            payeeName: COMPANY.upiName,
            amount: payment.amount.toFixed(2),
            transactionNote: `Invoice ${payment.invoiceNumber}`,
            transactionRef: payment.invoiceNumber,
            currency: 'INR',
          })).qr
        : undefined

    doc.rect(MARGIN, y, 100, 34)
    doc.rect(MARGIN + 103, y, CONTENT_WIDTH - 103, 34)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...INK)
    doc.text(`Bank Details - ${COMPANY.bankName}`, MARGIN + 3, y + 5)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.2)
    doc.setTextColor(30, 41, 59)
    doc.text(`Account Name: ${COMPANY.accountName}`, MARGIN + 3, y + 11)
    doc.text(`Account Number: ${COMPANY.accountNumber}`, MARGIN + 3, y + 16)
    doc.text(`IFSC: ${COMPANY.ifsc}`, MARGIN + 3, y + 21)
    doc.text(`Branch: ${COMPANY.branch}`, MARGIN + 3, y + 26)
    doc.text(`Ph: ${COMPANY.phones}`, MARGIN + 3, y + 31)

    if (qr) {
      const qrX = MARGIN + 73
      doc.addImage(qr, 'PNG', qrX, y + 6, 23, 23)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(5.8)
      doc.setTextColor(...INK)
      doc.text('Scan to Pay', qrX + 11.5, y + 32, { align: 'center' })
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...INK)
    doc.text('Terms and Conditions', MARGIN + 106, y + 5)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.1)
    doc.setTextColor(30, 41, 59)
    const terms = doc.splitTextToSize(termsText, CONTENT_WIDTH - 109)
    doc.text(terms, MARGIN + 106, y + 11)
  } else if (showTerms) {
    doc.rect(MARGIN, y, CONTENT_WIDTH, 22)
    doc.setFillColor(...SOFT)
    doc.rect(MARGIN, y, CONTENT_WIDTH, 6, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...INK)
    doc.text('Terms and Conditions', MARGIN + 3, y + 4.4)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.2)
    doc.setTextColor(30, 41, 59)
    const terms = doc.splitTextToSize(termsText, CONTENT_WIDTH - 6)
    doc.text(terms, MARGIN + 3, y + 11.5)
    y += 22
  }

  if (showBank) y += 34
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...INK)
  doc.text('For Jayam Granites', PAGE_WIDTH - MARGIN, y + 9, { align: 'right' })
  if (showBank) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.2)
    doc.setTextColor(...MUTED)
    doc.text('(Proprietor)', PAGE_WIDTH - MARGIN, y + 14, { align: 'right' })
  }
  doc.setTextColor(0, 0, 0)
}

function drawSummary(doc: jsPDF, startY: number, rows: [string, string][]) {
  autoTable(doc, {
    startY,
    margin: { top: 20, left: PAGE_WIDTH - MARGIN - 88, right: MARGIN, bottom: 16 },
    body: rows,
    theme: 'grid',
    styles: {
      fontSize: 7.8,
      cellPadding: 1.7,
      lineColor: LINE,
      lineWidth: 0.2,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 52, halign: 'left', fontStyle: 'bold' },
      1: { cellWidth: 36, halign: 'right' },
    },
    didParseCell: (data) => {
      const isGrand = data.row.index === rows.length - 1
      if (isGrand) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.fillColor = INK
        data.cell.styles.textColor = [255, 255, 255]
      }
    },
  })
  return (doc as any).lastAutoTable.finalY
}

function drawWords(doc: jsPDF, startY: number, text: string) {
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.8)
  doc.setTextColor(...INK)
  doc.text('Total Invoice amount in words:', MARGIN, startY)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(30, 41, 59)
  const lines = doc.splitTextToSize(text, CONTENT_WIDTH)
  doc.text(lines, MARGIN, startY + 4.5)
  return startY + 5 + (Array.isArray(lines) ? lines.length : 1) * 3.6
}

function drawInvoiceWords(doc: jsPDF, startY: number, text: string) {
  const lines = doc.splitTextToSize(text, CONTENT_WIDTH - 8)
  const height = 14 + (Array.isArray(lines) ? lines.length - 1 : 0) * 3.6

  doc.setFillColor(...SOFT)
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.3)
  doc.rect(MARGIN, startY, CONTENT_WIDTH, height, 'FD')
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.8)
  doc.line(MARGIN, startY, MARGIN, startY + height)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.8)
  doc.setTextColor(...MUTED)
  doc.text('TOTAL INVOICE AMOUNT IN WORDS', MARGIN + 4, startY + 5)
  doc.setFontSize(8)
  doc.setTextColor(...INK)
  doc.text(lines, MARGIN + 4, startY + 11)
  doc.setTextColor(0, 0, 0)
  return startY + height
}

async function drawInvoicePaymentAndSummary(
  doc: jsPDF,
  startY: number,
  rows: [string, string][],
  payment: { amount: number; invoiceNumber: string },
) {
  const qr =
    Number.isFinite(payment.amount) && payment.amount > 0
      ? (await generateUPIQR({
          payeeVPA: COMPANY.upiVpa,
          payeeName: COMPANY.upiName,
          amount: payment.amount.toFixed(2),
          transactionNote: `Invoice ${payment.invoiceNumber}`,
          transactionRef: payment.invoiceNumber,
          currency: 'INR',
        })).qr
      : undefined

  let y = startY
  const headerHeight = 8
  const paymentWidth = 85
  const summaryX = MARGIN + paymentWidth
  const summaryWidth = CONTENT_WIDTH - paymentWidth
  const estimatedHeight = Math.max(40, headerHeight + rows.length * 8.5)
  if (y + estimatedHeight > PAGE_HEIGHT - 15) {
    doc.addPage()
    y = 24
  }

  autoTable(doc, {
    startY: y + headerHeight,
    margin: { left: summaryX, right: MARGIN, bottom: 16 },
    body: rows,
    theme: 'grid',
    styles: {
      fontSize: 7.8,
      cellPadding: 1.7,
      lineColor: LINE,
      lineWidth: 0.2,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 47, halign: 'left', fontStyle: 'bold' },
      1: { cellWidth: summaryWidth - 47, halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.row.index === rows.length - 1) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.fillColor = INK
        data.cell.styles.textColor = [255, 255, 255]
      }
    },
  })

  const tableEndY = (doc as any).lastAutoTable.finalY
  const panelHeight = Math.max(40, tableEndY - y)

  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.3)
  doc.setFillColor(...SOFT)
  doc.rect(MARGIN, y, paymentWidth, headerHeight, 'F')
  doc.rect(summaryX, y, summaryWidth, headerHeight, 'F')
  doc.rect(MARGIN, y, CONTENT_WIDTH, panelHeight)
  doc.line(summaryX, y, summaryX, y + panelHeight)
  doc.line(MARGIN, y + headerHeight, PAGE_WIDTH - MARGIN, y + headerHeight)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.8)
  doc.setTextColor(...INK)
  doc.text('PAYMENT DETAILS (UPI & BANK)', MARGIN + 3, y + 5.3)
  doc.text('TAX & AMOUNT SUMMARY', summaryX + summaryWidth / 2, y + 5.3, { align: 'center' })

  const detailsX = qr ? MARGIN + 28 : MARGIN + 3
  if (qr) {
    doc.addImage(qr, 'PNG', MARGIN + 3, y + 15, 22, 22)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.1)
    doc.text('Scan to Pay', detailsX, y + 19.5)
  }
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.text(`A/c No: ${COMPANY.accountNumber}`, detailsX, y + 25)
  doc.text(`IFSC: ${COMPANY.ifsc}`, detailsX, y + 30)
  doc.text(`Branch: ${COMPANY.branch}`, detailsX, y + 35)
  doc.setTextColor(0, 0, 0)

  return y + panelHeight
}

type InvoiceUnit = { code?: string | null; name?: string | null } | null | undefined

const STANDARD_UNIT_SHORT_NAMES: Record<string, { singular: string; plural: string }> = {
  MG: { singular: 'MG', plural: 'MG' },
  G: { singular: 'G', plural: 'G' },
  KG: { singular: 'KG', plural: 'KG' },
  ML: { singular: 'ML', plural: 'ML' },
  L: { singular: 'L', plural: 'L' },
  PC: { singular: 'PC', plural: 'PCS' },
  PCS: { singular: 'PC', plural: 'PCS' },
  NOS: { singular: 'NO', plural: 'NOS' },
  PAIR: { singular: 'PAIR', plural: 'PAIR' },
  PKT: { singular: 'PKT', plural: 'PKT' },
  BOX: { singular: 'BOX', plural: 'BOX' },
  BAG: { singular: 'BAG', plural: 'BAG' },
  BTL: { singular: 'BTL', plural: 'BTL' },
  CAN: { singular: 'CAN', plural: 'CAN' },
  JAR: { singular: 'JAR', plural: 'JAR' },
  POUCH: { singular: 'PCH', plural: 'PCH' },
  BDL: { singular: 'BDL', plural: 'BDL' },
  TUBE: { singular: 'TUBE', plural: 'TUBE' },
  MM: { singular: 'MM', plural: 'MM' },
  CM: { singular: 'CM', plural: 'CM' },
  M: { singular: 'M', plural: 'M' },
  IN: { singular: 'IN', plural: 'IN' },
  FT: { singular: 'FT', plural: 'FT' },
  SQFT: { singular: 'SQFT', plural: 'SQFT' },
  SQM: { singular: 'SQM', plural: 'SQM' },
  SLAB: { singular: 'SLAB', plural: 'SLABS' },
  SLABS: { singular: 'SLAB', plural: 'SLABS' },
}

function unitShortNames(unit: InvoiceUnit): { singular: string; plural: string } {
  const unitKey = String(unit?.code ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
  const standardNames = STANDARD_UNIT_SHORT_NAMES[unitKey]
  if (standardNames) return standardNames

  const code = String(unit?.code ?? '').trim().toUpperCase()
  if (code) return { singular: code, plural: code }

  const alias = unit?.name?.match(/\(([^)]*)\)/)?.[1]?.trim()
  const shortName = alias || String(unit?.name ?? '').trim()
  return { singular: shortName, plural: shortName }
}

function formatInvoiceUnitQuantity(value: number | string | null | undefined, unit: InvoiceUnit, decimals: 0 | 2) {
  const quantity = Number(value ?? 0)
  const normalizedQuantity = Number.isFinite(quantity) ? quantity : 0
  const displayQuantity = normalizedQuantity.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: 2,
  })
  const names = unitShortNames(unit)
  const unitName = normalizedQuantity === 1 ? names.singular : names.plural
  return `${displayQuantity}${unitName ? ` ${unitName}` : ''}`
}

function itemSecondaryUnitQuantity(item: any): string {
  if (!item.slabCount || (!item.secondaryUnitId && item.unitId)) return '—'
  return formatInvoiceUnitQuantity(item.slabCount, item.secondaryUnit, 0)
}

function itemHsn(item: any): string {
  const code = String(item?.hsnCode ?? item?.productVariant?.product?.hsnCode ?? '').trim()
  return code || '—'
}

const GRANITE_FINISHES: { pattern: RegExp; label: string }[] = [
  { pattern: /leather/i, label: 'Leather' },
  { pattern: /flam/i, label: 'Flamed' },
  { pattern: /polish/i, label: 'Polished' },
]

/** Granite products are identified by their product category (or its parent). */
function isGraniteItem(item: any): boolean {
  const category = item?.productVariant?.product?.category
  return [category?.name, category?.parent?.name].some((name) =>
    String(name ?? '').toLowerCase().includes('granite'),
  )
}

function graniteFinishLabel(item: any): string {
  const typeAttribute = (item?.productVariant?.attributes ?? []).find((entry: any) => {
    const code = String(entry?.attribute?.code ?? '').toUpperCase()
    const name = String(entry?.attribute?.name ?? '').toLowerCase()
    return code === 'TYPE' || code === 'FINISH' || name === 'type' || name === 'finish'
  })

  const candidates = [typeAttribute?.attributeValue?.value, item?.description]
  for (const candidate of candidates) {
    const value = String(candidate ?? '')
    const finish = GRANITE_FINISHES.find(({ pattern }) => pattern.test(value))
    if (finish) return finish.label
  }
  return 'Polished'
}

/**
 * Tax invoices should not expose the granite shade/name. Granite lines are
 * collapsed to their finish (e.g. "Polished Granites"); other items keep their
 * normal description.
 */
function taxInvoiceDescription(item: any): string {
  if (!isGraniteItem(item)) return item?.description ?? '-'
  return `${graniteFinishLabel(item)} Granites`
}

/** Granite lines show only the finish; other products keep their own description. */
function genericDescription(item: any): string {
  if (!isGraniteItem(item)) return String(item?.description ?? '-')
  return `${graniteFinishLabel(item)} Granites`
}

function genericDescriptions(items: any[]): string[] {
  const base = items.map((item) => genericDescription(item))
  const counts = base.reduce<Record<string, number>>((acc, label) => {
    acc[label] = (acc[label] ?? 0) + 1
    return acc
  }, {})
  const running: Record<string, number> = {}
  return base.map((label) => {
    if ((counts[label] ?? 0) <= 1) return label
    running[label] = (running[label] ?? 0) + 1
    return `${label} ${running[label]}`
  })
}

function adjustedTransportRate(rate: number): number {
  const original = Number(rate) || 0
  const halved = Math.round((original * 0.5) / 5) * 5
  return Math.min(100, Math.max(65, halved || 65))
}

function baseDoc() {
  return new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
}

const tableStyles = {
  theme: 'grid' as const,
  styles: {
    fontSize: 7.4,
    cellPadding: 1.8,
    lineColor: LINE,
    lineWidth: 0.2,
    textColor: [30, 41, 59] as [number, number, number],
  },
  headStyles: {
    fillColor: INK,
    textColor: [255, 255, 255] as [number, number, number],
    fontStyle: 'bold' as const,
    halign: 'center' as const,
    cellPadding: 2.2,
  },
  footStyles: {
    fillColor: SOFT,
    textColor: INK,
    fontStyle: 'bold' as const,
  },
  alternateRowStyles: { fillColor: STRIPE },
}

export async function buildInvoicePdf(inv: any): Promise<jsPDF> {
  const doc = baseDoc()
  const infoY = drawCompanyHeader(doc, {
    showGstin: true,
    rightTitle: 'TAX INVOICE',
    rightSubtitle: 'Original for Recipient',
  })
  drawInfo(doc, inv, 'taxInvoice', infoY)

  const items = inv.items ?? []
  const computedSubtotal = round2(
    items.reduce((sum: number, item: any) => sum + Number(item.qty) * Number(item.rate), 0),
  )
  const subtotal = Number(inv.subtotal ?? computedSubtotal)

  // GST tax invoice shows product value + GST only. Loading/unloading and
  // transport charges are intentionally excluded (they appear on the other bills).
  const discountAmount = Number(inv.discountAmount ?? 0)
  const taxableAmount = Number(
    inv.taxableAmount ?? round2(inv.isHalfGst ? subtotal / 2 : subtotal),
  )
  const cgstAmount = Number(
    inv.cgstAmount ?? round2(inv.isGst ? taxableAmount * 0.09 : 0),
  )
  const sgstAmount = Number(
    inv.sgstAmount ?? round2(inv.isGst ? taxableAmount * 0.09 : 0),
  )
  const taxBeforeRound = round2(subtotal - discountAmount + cgstAmount + sgstAmount)
  const roundOffAmount = round2(Math.ceil(taxBeforeRound) - taxBeforeRound)
  const grandTotal = round2(taxBeforeRound + roundOffAmount)

  autoTable(doc, {
    startY: infoY + 43,
    head: [['S.No', 'Description of Goods', 'HSN Code', 'Unit', 'Secondary Unit', 'Rate (Rs.)', 'Amount (Rs.)']],
    body: items.map((item: any, index: number) => [
      index + 1,
      taxInvoiceDescription(item),
      itemHsn(item),
      formatInvoiceUnitQuantity(item.qty, item.unit, 2),
      itemSecondaryUnitQuantity(item),
      Number(item.rate ?? 0).toFixed(2),
      Number(item.amount ?? 0).toFixed(2),
    ]),
    ...tableStyles,
    margin: { top: 20, left: MARGIN, right: MARGIN, bottom: 16 },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 50 },
      2: { cellWidth: 16, halign: 'center' },
      3: { cellWidth: 34, halign: 'right' },
      4: { cellWidth: 32, halign: 'right' },
      5: { cellWidth: 21, halign: 'right' },
      6: { cellWidth: 25, halign: 'right' },
    },
  })

  let y = (doc as any).lastAutoTable.finalY + 5
  const summaryRows: [string, string][] = [['Products Total', money(subtotal)]]
  if (discountAmount > 0) summaryRows.push(['Discount', `- ${money(discountAmount)}`])
  if (inv.isGst) {
    const suffix = inv.isHalfGst ? ' (Half GST)' : ''
    summaryRows.push([`CGST @ 9%${suffix}`, money(cgstAmount)])
    summaryRows.push([`SGST @ 9%${suffix}`, money(sgstAmount)])
  }
  if (Math.abs(roundOffAmount) > 0.001) summaryRows.push(['Round Off', money(roundOffAmount)])
  summaryRows.push(['GRAND TOTAL', money(grandTotal)])

  y = drawInvoiceWords(doc, y + 5, numberToWords(grandTotal)) + 5
  await drawInvoicePaymentAndSummary(doc, y, summaryRows, {
    amount: grandTotal,
    invoiceNumber: String(inv.invoiceNumber ?? ''),
  })
  finalizePdf(doc, { footerLeft: 'This is a computer generated document.' })
  doc.setProperties({ title: invoicePdfFilename(inv).replace(/\.pdf$/i, '') })
  return doc
}

async function buildAdjustedBill(inv: any, mode: 'transport' | 'original'): Promise<jsPDF> {
  const doc = baseDoc()
  const isOriginalBill = mode === 'original'
  const infoY = isOriginalBill
    ? drawSimpleCompanyHeader(doc)
    : drawCompanyHeader(doc, { showGstin: true })
  const infoHeight = drawInfo(doc, inv, isOriginalBill ? 'originalBill' : 'adjusted', infoY)

  const items = inv.items ?? []
  const descriptions = genericDescriptions(items)
  const rates = items.map((item: any) =>
    mode === 'transport' ? adjustedTransportRate(Number(item.rate ?? 0)) : Number(item.rate ?? 0),
  )
  const subtotal = round2(
    items.reduce((sum: number, item: any, index: number) => sum + Number(item.qty ?? 0) * rates[index], 0),
  )

  const gstEnabled = mode === 'transport' ? true : Boolean(inv.isGst)
  const halfGst = mode === 'transport' ? false : Boolean(inv.isHalfGst)
  const taxableAmount = gstEnabled ? round2(halfGst ? subtotal / 2 : subtotal) : 0
  const cgstAmount = round2(taxableAmount * 0.09)
  const sgstAmount = round2(taxableAmount * 0.09)
  const totalTaxAmount = round2(cgstAmount + sgstAmount)
  const loadingAmount = isOriginalBill ? Number(inv.loadingAmount ?? 0) : 0
  const transport = isOriginalBill ? inv.invoiceTransports?.[0] : undefined
  const transportAmount = Number(transport?.amount ?? 0)
  const roundOffAmount = isOriginalBill ? Number(inv.roundOffAmount ?? 0) : 0
  const grandTotal = round2(
    subtotal + loadingAmount + transportAmount + totalTaxAmount + roundOffAmount,
  )

  const showHsn = mode === 'transport'
  autoTable(doc, {
    startY: infoY + infoHeight + 5,
    head: [showHsn
      ? ['S.No', 'Description of Goods', 'HSN Code', 'Unit', 'Secondary Unit', 'Rate (Rs.)', 'Amount (Rs.)']
      : ['S.No', 'Description of Goods', 'Unit', 'Secondary Unit', 'Rate (Rs.)', 'Amount (Rs.)']],
    body: items.map((item: any, index: number) => showHsn
      ? [
          index + 1,
          descriptions[index],
          itemHsn(item),
          formatInvoiceUnitQuantity(item.qty, item.unit, 2),
          itemSecondaryUnitQuantity(item),
          rates[index].toFixed(2),
          round2(Number(item.qty ?? 0) * rates[index]).toFixed(2),
        ]
      : [
          index + 1,
          descriptions[index],
          formatInvoiceUnitQuantity(item.qty, item.unit, 2),
          itemSecondaryUnitQuantity(item),
          rates[index].toFixed(2),
          round2(Number(item.qty ?? 0) * rates[index]).toFixed(2),
        ]),
    ...tableStyles,
    margin: { top: 20, left: MARGIN, right: MARGIN, bottom: 16 },
    columnStyles: showHsn
      ? {
          0: { cellWidth: 12, halign: 'center' },
          1: { cellWidth: 50 },
          2: { cellWidth: 16, halign: 'center' },
          3: { cellWidth: 34, halign: 'right' },
          4: { cellWidth: 32, halign: 'right' },
          5: { cellWidth: 21, halign: 'right' },
          6: { cellWidth: 25, halign: 'right' },
        }
      : {
          0: { cellWidth: 12, halign: 'center' },
          1: { cellWidth: 66 },
          2: { cellWidth: 34, halign: 'right' },
          3: { cellWidth: 32, halign: 'right' },
          4: { cellWidth: 21, halign: 'right' },
          5: { cellWidth: 25, halign: 'right' },
        },
  })

  let y = (doc as any).lastAutoTable.finalY + 5
  const summaryRows: [string, string][] = [['Products Total', money(subtotal)]]
  if (loadingAmount > 0) summaryRows.push(['Loading / Unloading', money(loadingAmount)])
  if (transportAmount > 0) {
    summaryRows.push([
      transport?.transportProvider?.name
        ? `Transport (${transport.transportProvider.name})`
        : 'Transport Charges',
      money(transportAmount),
    ])
  }
  if (gstEnabled) {
    const suffix = halfGst ? ' (Half GST)' : ''
    summaryRows.push([`CGST @ 9%${suffix}`, money(cgstAmount)])
    summaryRows.push([`SGST @ 9%${suffix}`, money(sgstAmount)])
  }
  if (Math.abs(roundOffAmount) > 0.001) {
    summaryRows.push(['Round Off', money(roundOffAmount)])
  }
  summaryRows.push(['GRAND TOTAL', money(grandTotal)])

  y = drawSummary(doc, y, summaryRows) + 7
  y = drawWords(doc, y, numberToWords(grandTotal))
  await drawBankAndTerms(
    doc,
    y + 3,
    mode === 'transport',
    mode === 'transport'
      ? {
          amount: grandTotal,
          invoiceNumber: String(inv.invoiceNumber ?? ''),
        }
      : undefined,
    mode === 'transport',
  )
  finalizePdf(doc, { footerLeft: 'This is a computer generated document.' })
  return doc
}

export function buildTransportBillPdf(inv: any, invoiceNumber: string): Promise<jsPDF> {
  if (!invoiceNumber.trim()) {
    return Promise.reject(new Error('The next tax invoice number is unavailable'))
  }
  return buildAdjustedBill({ ...inv, invoiceNumber }, 'transport')
}

export function buildOriginalBillPdf(inv: any): Promise<jsPDF> {
  return buildAdjustedBill(inv, 'original')
}

export function invoicePdfFilename(inv: any): string {
  const invoiceNumber = String(inv.invoiceNumber ?? inv.id ?? 'invoice').replace(/[<>:"/\\|?*]/g, '-')
  return `Tax Invoice - ${COMPANY.upiName} (${invoiceNumber}).pdf`
}

export async function downloadInvoicePdf(inv: any): Promise<void> {
  downloadPdf(await buildInvoicePdf(inv), invoicePdfFilename(inv))
}
