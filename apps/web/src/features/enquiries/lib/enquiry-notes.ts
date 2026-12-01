import dayjs from '@/lib/dayjs'

export type EnquiryHistoryEntry = {
  id: string
  timestamp: string | null
  text: string
}

export type ParsedEnquiryNotes = {
  requirementsHtml: string
  history: EnquiryHistoryEntry[]
}

// Follow-up notes are appended by the API as `<p>[ISO timestamp] note</p>`.
const HISTORY_ENTRY = /^\[(\d{4}-\d{2}-\d{2}T[^\]]+)\]\s*/

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 's', 'strike', 'u', 'code', 'pre',
  'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'hr', 'div', 'span',
])
const BLOCKED_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math',
  'form', 'input', 'button', 'link', 'meta',
])

/** Keep TipTap formatting while dropping attributes and unsafe elements. */
function sanitizeRichText(html: string): string {
  if (typeof DOMParser === 'undefined' || typeof document === 'undefined') {
    return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  }

  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const output = document.createElement('div')

  const copy = (node: Node, target: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      target.appendChild(document.createTextNode(node.textContent ?? ''))
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return

    const element = node as Element
    const tag = element.tagName.toLowerCase()
    if (BLOCKED_TAGS.has(tag)) return

    const destination = ALLOWED_TAGS.has(tag) ? document.createElement(tag) : target
    Array.from(element.childNodes).forEach((child) => copy(child, destination))
    if (destination !== target) target.appendChild(destination)
  }

  Array.from(parsed.body.childNodes).forEach((node) => copy(node, output))
  return output.innerHTML
}

type NoteBlock = { text: string; html: string }

function collectBlocks(node: Node, blocks: NoteBlock[]): void {
  if (node.nodeType !== Node.ELEMENT_NODE) {
    const text = node.textContent ?? ''
    if (text.trim()) blocks.push({ text, html: text })
    return
  }

  const element = node as Element
  const tag = element.tagName.toLowerCase()
  if (BLOCKED_TAGS.has(tag)) return
  if (['p', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr'].includes(tag)) {
    blocks.push({ text: element.textContent ?? '', html: element.outerHTML })
    return
  }

  Array.from(element.childNodes).forEach((child) => collectBlocks(child, blocks))
}

/**
 * Split the stored requirements HTML into the original requirements and the
 * timestamped follow-up notes appended over time. Existing (old) history is
 * kept in the same HTML blob, so parsing it here makes all of it visible.
 */
export function parseEnquiryNotes(html: string | null | undefined): ParsedEnquiryNotes {
  if (!html) return { requirementsHtml: '', history: [] }

  const blocks: NoteBlock[] = []
  if (typeof DOMParser !== 'undefined') {
    const document = new DOMParser().parseFromString(html, 'text/html')
    Array.from(document.body.childNodes).forEach((node) => collectBlocks(node, blocks))
  } else {
    html
      .split(/(?=<p\b)/i)
      .forEach((part) => blocks.push({ text: part.replace(/<[^>]*>/g, ' '), html: part }))
  }

  const requirements: string[] = []
  const history: EnquiryHistoryEntry[] = []

  blocks.forEach((block, index) => {
    const text = block.text.replace(/\s+/g, ' ').trim()
    if (!text) return

    const match = HISTORY_ENTRY.exec(text)
    if (match) {
      history.push({
        id: `${index}-${match[1]}`,
        timestamp: match[1],
        text: text.slice(match[0].length).trim(),
      })
      return
    }

    requirements.push(block.html)
  })

  return {
    requirementsHtml: sanitizeRichText(requirements.join('')),
    history,
  }
}

export function formatHistoryTimestamp(value: string | null | undefined): string {
  if (!value) return '—'
  const date = dayjs(value)
  return date.isValid() ? date.format('DD MMM YYYY, hh:mm A') : value
}
