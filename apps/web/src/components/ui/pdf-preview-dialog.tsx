import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Minus,
  Plus,
} from 'lucide-react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// react-pdf defaults to a relative worker path, which breaks under Vite's
// hashed asset pipeline. Point it at the bundled worker explicitly.
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

type PdfPreviewDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  file: Blob | null
  title: string
  filename?: string
  /** Extra controls rendered above the viewer (e.g. document variant tabs). */
  toolbar?: ReactNode
  /** Generation or other preview error supplied by the caller. */
  error?: string | null
}

export function PdfPreviewDialog({
  open,
  onOpenChange,
  file,
  title,
  filename = 'document.pdf',
  toolbar,
  error,
}: PdfPreviewDialogProps) {
  const [numPages, setNumPages] = useState(0)
  const [pageNumber, setPageNumber] = useState(1)
  const [scale, setScale] = useState(1)
  const [loadError, setLoadError] = useState<string | null>(null)

  const source = useMemo(() => file, [file])

  useEffect(() => {
    if (!open) return
    setNumPages(0)
    setPageNumber(1)
    setScale(1)
    setLoadError(null)
  }, [open, source])

  const openInNewTab = useCallback(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    window.open(url, '_blank', 'noopener,noreferrer')
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }, [file])

  const download = useCallback(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }, [file, filename])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <DialogHeader className="shrink-0 space-y-1 border-b px-5 py-4 pr-14 text-left">
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileText className="size-4 text-muted-foreground" />
            {title}
          </DialogTitle>
          <DialogDescription className="truncate text-xs">{filename}</DialogDescription>
        </DialogHeader>

        {toolbar && (
          <div className="flex shrink-0 flex-wrap items-center gap-1 border-b px-4 py-2">{toolbar}</div>
        )}

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              disabled={pageNumber <= 1}
              aria-label="Previous page"
              onClick={() => setPageNumber((page) => Math.max(1, page - 1))}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-[70px] text-center text-xs font-medium tabular-nums">
              {numPages ? `${pageNumber} / ${numPages}` : '—'}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              disabled={numPages > 0 && pageNumber >= numPages}
              aria-label="Next page"
              onClick={() => setPageNumber((page) => Math.min(numPages, page + 1))}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              disabled={scale <= 0.6}
              aria-label="Zoom out"
              onClick={() => setScale((value) => Math.max(0.6, Number((value - 0.1).toFixed(1))))}
            >
              <Minus className="size-4" />
            </Button>
            <span className="min-w-[44px] text-center text-xs font-medium tabular-nums">
              {Math.round(scale * 100)}%
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              disabled={scale >= 2}
              aria-label="Zoom in"
              onClick={() => setScale((value) => Math.min(2, Number((value + 0.1).toFixed(1))))}
            >
              <Plus className="size-4" />
            </Button>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={openInNewTab}
              disabled={!file}
            >
              <ExternalLink className="mr-1 size-3.5" /> Open
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={download}
              disabled={!file}
            >
              <Download className="mr-1 size-3.5" /> Download
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-muted/40 p-4">
          {!file ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Generating PDF preview...
            </div>
          ) : error || loadError ? (
            <div className="flex h-64 items-center justify-center rounded-md border border-destructive/30 bg-destructive/5 px-6 text-center text-sm font-medium text-destructive">
              {error || loadError}
            </div>
          ) : (
            <div className={cn('flex flex-col items-center gap-4')}>
              <Document
                file={source}
                onLoadSuccess={({ numPages: count }) => {
                  setNumPages(count)
                  setLoadError(null)
                }}
                onLoadError={(error) => setLoadError(error.message || 'Failed to load PDF preview')}
                loading={
                  <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Loading PDF...
                  </div>
                }
                error={
                  <div className="flex h-64 items-center justify-center text-sm font-medium text-destructive">
                    Failed to load PDF preview
                  </div>
                }
              >
                <Page
                  pageNumber={pageNumber}
                  scale={scale}
                  renderTextLayer
                  renderAnnotationLayer
                  className="shadow-md"
                />
              </Document>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
