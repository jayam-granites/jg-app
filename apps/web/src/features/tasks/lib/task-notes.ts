import dayjs from '@/lib/dayjs'

export type TaskNoteEntry = {
  id: string
  timestamp: string | null
  text: string
}

// Notes are appended by the API as `[ISO timestamp] note`, one per line.
const NOTE_ENTRY = /(?:^|\n)\[([^\]]+)\]\s*([\s\S]*?)(?=\n\[[^\]]+\]|$)/g

export function parseTaskNotes(notes: string | null | undefined): TaskNoteEntry[] {
  if (!notes?.trim()) return []

  const entries: TaskNoteEntry[] = []
  let match: RegExpExecArray | null
  while ((match = NOTE_ENTRY.exec(notes)) !== null) {
    const text = (match[2] ?? '').trim()
    if (!text && !match[1]) continue
    entries.push({
      id: `${match.index}-${match[1]}`,
      timestamp: match[1] ?? null,
      text,
    })
  }
  return entries
}

export function formatTaskTimestamp(value: string | null | undefined): string {
  if (!value) return '—'
  const date = dayjs(value)
  return date.isValid() ? date.format('DD MMM YYYY, hh:mm A') : value
}
