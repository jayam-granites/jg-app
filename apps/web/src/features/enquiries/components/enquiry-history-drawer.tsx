import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  FileText,
  History,
  MessageSquarePlus,
  Send,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { formatDate } from '@/lib/date'
import { statusBadgeClass } from '@/features/tasks/lib/task-badges'
import { useEnquiry, useLogFollowUp, type EnquiryDetail } from '../hooks/use-enquiries'
import { formatHistoryTimestamp, parseEnquiryNotes } from '../lib/enquiry-notes'

type EnquiryHistoryDrawerProps = {
  enquiryId: number | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onRequestClose?: (
    enquiry: EnquiryDetail,
    status: 'CLOSED_WON' | 'CLOSED_LOST',
  ) => void
}

function StatusBadge({ status }: { status: string }) {
  const variant =
    status === 'CLOSED_WON'
      ? 'default'
      : status === 'CLOSED_LOST'
        ? 'destructive'
        : status.startsWith('FOLLOW_UP')
          ? 'secondary'
          : 'outline'

  return <Badge variant={variant}>{status.replaceAll('_', ' ')}</Badge>
}

export function EnquiryHistoryDrawer({
  enquiryId,
  open,
  onOpenChange,
  onRequestClose,
}: EnquiryHistoryDrawerProps) {
  const { data, isLoading, isError, refetch } = useEnquiry(enquiryId)
  const addNote = useLogFollowUp()
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState('')

  const parsed = useMemo(
    () => parseEnquiryNotes(data?.requirementsNotes),
    [data?.requirementsNotes],
  )

  const canAddNote = Boolean(
    data?.isActive && data.status !== 'CLOSED_WON' && data.status !== 'CLOSED_LOST',
  )

  function handleAddNote() {
    if (!enquiryId || !note.trim()) {
      setNoteError('Enter a note before saving')
      return
    }
    setNoteError('')
    addNote.mutate(
      { id: enquiryId, notes: note.trim() },
      {
        onSuccess: () => setNote(''),
        onError: (error) => setNoteError(error.message),
      },
    )
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex flex-col gap-4 overflow-hidden sm:max-w-2xl">
        <SheetHeader className="pr-8 text-left">
          <SheetTitle className="flex items-center gap-2">
            <History className="size-4 text-primary" />
            {data?.customerName ?? 'Enquiry history'}
          </SheetTitle>
          <SheetDescription>
            Requirements, follow-up notes and complete history
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <div className="flex flex-col gap-4 py-2">
            <Skeleton className="h-28 w-full rounded-lg" />
            <Skeleton className="h-40 w-full rounded-lg" />
            <Skeleton className="h-56 w-full rounded-lg" />
          </div>
        ) : isError || !data ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <AlertTriangle className="size-8 text-warning" />
              <div>
                <p className="font-medium">Could not load enquiry history</p>
                <p className="text-sm text-muted-foreground">Check the connection and try again.</p>
              </div>
              <Button variant="outline" onClick={() => void refetch()}>Retry</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
            <Card>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="size-4 text-primary" />
                    <p className="text-sm font-semibold">Requirements &amp; quotes</p>
                  </div>
                  <Badge variant="outline" className="rounded-full">Original details</Badge>
                </div>
                <Separator />
                {parsed.requirementsHtml ? (
                  <div className="rich-text-editor rounded-md border border-border/60 bg-background">
                    <div
                      className="rich-text-content px-3 py-2 text-sm leading-relaxed"
                      style={{ maxHeight: 'none', overflow: 'visible' }}
                      dangerouslySetInnerHTML={{ __html: parsed.requirementsHtml }}
                    />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No requirements recorded.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{data.customerName}</span>
                    <StatusBadge status={data.status} />
                  </div>
                  <div className="flex items-center gap-2">
                    {canAddNote && onRequestClose && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onRequestClose(data, 'CLOSED_WON')}
                        >
                          Close as won
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onRequestClose(data, 'CLOSED_LOST')}
                        >
                          Close as lost
                        </Button>
                      </>
                    )}
                    <span className="font-mono text-xs text-muted-foreground">Enquiry #{data.id}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Mobile</p>
                    <p className="font-medium">{data.mobile}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Created</p>
                    <p className="font-medium">{formatDate(data.createdAt)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Follow-ups</p>
                    <p className="font-medium">{data.followUpCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Next follow-up</p>
                    <p className="font-medium">{formatHistoryTimestamp(data.followUpDueDate)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Record</p>
                    <p className="font-medium">{data.isActive ? 'Active' : 'Archived'}</p>
                  </div>
                </div>
                {data.closeReason && (
                  <p className="text-xs text-muted-foreground">
                    Close reason: <span className="text-foreground">{data.closeReason}</span>
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="size-4 text-primary" />
                    <p className="text-sm font-semibold">Follow-up history</p>
                  </div>
                  <Badge variant="secondary" className="rounded-full">
                    {parsed.history.length} {parsed.history.length === 1 ? 'note' : 'notes'}
                  </Badge>
                </div>
                <Separator />
                {data.followUpCount > parsed.history.length && (
                  <p className="text-xs text-muted-foreground">
                    {data.followUpCount - parsed.history.length} follow-up(s) were logged without notes.
                  </p>
                )}
                {parsed.history.length === 0 ? (
                  <div className="rounded-lg bg-muted/40 px-3 py-6 text-center text-sm text-muted-foreground">
                    No follow-up notes yet. Add the first note below.
                  </div>
                ) : (
                  <ol className="flex flex-col gap-3">
                    {[...parsed.history].reverse().map((entry, index) => (
                      <li
                        key={entry.id}
                        className="rounded-lg border border-border/70 bg-muted/20 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-foreground">
                            {formatHistoryTimestamp(entry.timestamp)}
                          </span>
                          <Badge variant="outline" className="rounded-full text-[10px]">
                            #{parsed.history.length - index}
                          </Badge>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">
                          {entry.text || 'Follow-up logged'}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="size-4 text-primary" />
                    <p className="text-sm font-semibold">Follow-up tasks</p>
                  </div>
                  <Badge variant="outline" className="rounded-full">{data.tasks.length}</Badge>
                </div>
                <Separator />
                {data.tasks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No linked tasks.</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {data.tasks.map((task) => (
                      <li
                        key={task.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2 text-sm"
                      >
                        <span className="font-medium">{task.title}</span>
                        <div className="flex items-center gap-2">
                          <Badge className={statusBadgeClass(task.status)}>
                            {task.status.replaceAll('_', ' ')}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {formatHistoryTimestamp(task.dueDate)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex items-center gap-2">
                  <MessageSquarePlus className="size-4 text-primary" />
                  <p className="text-sm font-semibold">Add a note</p>
                </div>
                <Separator />
                {!canAddNote && (
                  <p className="text-xs text-muted-foreground">
                    {!data.isActive
                      ? 'This enquiry is archived. Restore it to add notes.'
                      : 'This enquiry is closed. Reopen it to add notes.'}
                  </p>
                )}
                <Textarea
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value)
                    setNoteError('')
                  }}
                  placeholder="What happened on this follow-up?"
                  disabled={!canAddNote || addNote.isPending}
                  rows={3}
                />
                {(noteError || addNote.error) && (
                  <p role="alert" className="text-xs text-destructive">
                    {noteError || addNote.error?.message}
                  </p>
                )}
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleAddNote}
                    disabled={!canAddNote || addNote.isPending || !note.trim()}
                  >
                    <Send data-icon="inline-start" />
                    {addNote.isPending ? 'Adding…' : 'Add note'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
