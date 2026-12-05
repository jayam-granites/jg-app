import { useMemo, useState } from 'react'
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  FileText,
  History,
  ListTodo,
  MessageSquarePlus,
  RotateCcw,
  Send,
  UserRound,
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
import { Textarea } from '@/components/ui/textarea'
import { useAddTaskNote, useUpdateTask, type TaskRecord } from '../hooks/use-tasks'
import {
  linkBadgeClass,
  priorityBadgeClass,
  statusBadgeClass,
} from '../lib/task-badges'
import { LABEL_BY_FIELD, linkedField, linkedName } from '../lib/task-links'
import { formatTaskTimestamp, parseTaskNotes } from '../lib/task-notes'

type TaskDetailDrawerProps = {
  task: TaskRecord | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function TaskDetailDrawer({ task, open, onOpenChange }: TaskDetailDrawerProps) {
  const addNote = useAddTaskNote()
  const updateTask = useUpdateTask()
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState('')

  const notes = useMemo(() => parseTaskNotes(task?.notes), [task?.notes])
  const field = task ? linkedField(task) : null
  const typeLabel = field ? LABEL_BY_FIELD[field] : null

  function close(nextOpen: boolean) {
    if (!nextOpen) {
      setNote('')
      setNoteError('')
    }
    onOpenChange(nextOpen)
  }

  function handleAddNote() {
    if (!task || !note.trim()) {
      setNoteError('Enter a note before saving')
      return
    }
    setNoteError('')
    addNote.mutate(
      { id: task.id, notes: note.trim() },
      {
        onSuccess: () => setNote(''),
        onError: (error) => setNoteError(error.message),
      },
    )
  }

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent side="right" className="flex flex-col gap-4 overflow-hidden sm:max-w-2xl">
        <SheetHeader className="pr-8 text-left">
          <SheetTitle className="flex items-center gap-2">
            <ListTodo className="size-4 text-primary" />
            {task?.title ?? 'Task details'}
          </SheetTitle>
          <SheetDescription>Task information, linked contact and follow-up notes</SheetDescription>
        </SheetHeader>

        {!task ? (
          <div className="flex flex-1 items-center justify-center py-10 text-sm text-muted-foreground">
            Select a task to view its details.
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
            <Card>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{task.title}</span>
                    <Badge className={statusBadgeClass(task.status)}>
                      {task.status.replaceAll('_', ' ')}
                    </Badge>
                    <Badge className={priorityBadgeClass(task.priority)}>{task.priority}</Badge>
                  </div>
                  <span className="font-mono text-xs text-muted-foreground">Task #{task.id}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {task.status !== 'COMPLETED' && task.status !== 'CANCELLED' && (
                    <>
                      <Button
                        size="sm"
                        onClick={() =>
                          updateTask.mutate({ id: task.id, data: { status: 'COMPLETED' } })
                        }
                        disabled={updateTask.isPending}
                      >
                        <CheckCircle2 data-icon="inline-start" />
                        Close follow-up
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          updateTask.mutate({ id: task.id, data: { status: 'CANCELLED' } })
                        }
                        disabled={updateTask.isPending}
                      >
                        <Ban data-icon="inline-start" />
                        Cancel follow-up
                      </Button>
                    </>
                  )}
                  {(task.status === 'COMPLETED' || task.status === 'CANCELLED') && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        updateTask.mutate({ id: task.id, data: { status: 'PENDING' } })
                      }
                      disabled={updateTask.isPending}
                    >
                      <RotateCcw data-icon="inline-start" />
                      Reopen follow-up
                    </Button>
                  )}
                </div>
                {updateTask.error && (
                  <p role="alert" className="text-xs text-destructive">
                    {updateTask.error.message}
                  </p>
                )}
                <Separator />
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Due</p>
                    <p className="flex items-center gap-1.5 font-medium">
                      <CalendarClock className="size-3.5 text-muted-foreground" />
                      {formatTaskTimestamp(task.dueDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Linked contact</p>
                    <p className="flex items-center gap-1.5 font-medium">
                      <UserRound className="size-3.5 text-muted-foreground" />
                      {linkedName(task)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Contact type</p>
                    <p className="font-medium">
                      {typeLabel ? (
                        <Badge className={linkBadgeClass(typeLabel)}>{typeLabel}</Badge>
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Created</p>
                    <p className="font-medium">{formatTaskTimestamp(task.createdAt)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Record</p>
                    <p className="font-medium">{task.isActive ? 'Active' : 'Archived'}</p>
                  </div>
                </div>
                <Separator />
                <div className="flex items-start gap-2">
                  <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                    {task.description?.trim() || 'No description recorded.'}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="size-4 text-primary" />
                    <p className="text-sm font-semibold">Follow-up notes</p>
                  </div>
                  <Badge className="border-transparent bg-primary text-primary-foreground">
                    {notes.length} {notes.length === 1 ? 'note' : 'notes'}
                  </Badge>
                </div>
                <Separator />
                {notes.length === 0 ? (
                  <div className="rounded-lg bg-muted/40 px-3 py-6 text-center text-sm text-muted-foreground">
                    No follow-up notes yet. Add the first note below.
                  </div>
                ) : (
                  <ol className="flex flex-col gap-3">
                    {[...notes].reverse().map((entry, index) => (
                      <li key={entry.id} className="rounded-lg border border-border/70 bg-muted/20 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-foreground">
                            {formatTaskTimestamp(entry.timestamp)}
                          </span>
                          <Badge variant="outline" className="rounded-full text-[10px]">
                            #{notes.length - index}
                          </Badge>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">
                          {entry.text || 'Follow-up note added'}
                        </p>
                      </li>
                    ))}
                  </ol>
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
                {!task.isActive && (
                  <p className="text-xs text-muted-foreground">
                    This task is archived. Restore it to add notes.
                  </p>
                )}
                <Textarea
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value)
                    setNoteError('')
                  }}
                  placeholder="What happened on this follow-up?"
                  disabled={!task.isActive || addNote.isPending}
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
                    disabled={!task.isActive || addNote.isPending || !note.trim()}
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
