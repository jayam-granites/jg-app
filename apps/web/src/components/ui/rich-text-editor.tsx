import { useEffect } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'

type ToolbarButtonProps = {
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
}

function ToolbarButton({ icon: Icon, label, onClick, active, disabled }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active ?? false}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors',
        'hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
        'disabled:cursor-not-allowed disabled:opacity-40',
        active && 'bg-accent text-accent-foreground',
      )}
    >
      <Icon className="size-3.5" />
    </button>
  )
}

export type RichTextEditorProps = {
  id?: string
  value: string
  onChange: (html: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}

/**
 * TinyMCE-style WYSIWYG editor. Stores HTML in the bound value; use
 * `htmlToText()` when a plain-text preview is needed.
 */
export function RichTextEditor({
  id,
  value,
  onChange,
  placeholder = 'Write notes, quotes and follow-up history…',
  disabled = false,
  className,
}: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      Placeholder.configure({ placeholder }),
    ],
    content: value || '',
    editable: !disabled,
    onUpdate: ({ editor: instance }) => onChange(instance.getHTML()),
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        class: 'rich-text-content min-h-28 w-full px-3 py-2 text-sm leading-relaxed outline-none',
        'aria-label': placeholder,
      },
    },
  })

  // Keep the editor in sync when the form switches records (e.g. Edit another enquiry).
  useEffect(() => {
    if (!editor || editor.getHTML() === value) return
    editor.commands.setContent(value || '', { emitUpdate: false })
  }, [editor, value])

  if (!editor) {
    return <div className={cn('rounded-md border border-input bg-background px-3 py-2 text-sm text-muted-foreground', className)}>Loading editor…</div>
  }

  const chain = () => editor.chain().focus()

  return (
    <div
      className={cn(
        'rich-text-editor overflow-hidden rounded-md border border-input bg-background shadow-xs transition-all duration-150 ease-out',
        'focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25',
        disabled && 'cursor-not-allowed opacity-60',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 px-1.5 py-1">
        <ToolbarButton icon={Bold} label="Bold" active={editor.isActive('bold')} disabled={disabled} onClick={() => chain().toggleBold().run()} />
        <ToolbarButton icon={Italic} label="Italic" active={editor.isActive('italic')} disabled={disabled} onClick={() => chain().toggleItalic().run()} />
        <ToolbarButton icon={Strikethrough} label="Strikethrough" active={editor.isActive('strike')} disabled={disabled} onClick={() => chain().toggleStrike().run()} />
        <ToolbarButton icon={Heading2} label="Heading" active={editor.isActive('heading')} disabled={disabled} onClick={() => chain().toggleHeading({ level: 2 }).run()} />
        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
        <ToolbarButton icon={List} label="Bullet list" active={editor.isActive('bulletList')} disabled={disabled} onClick={() => chain().toggleBulletList().run()} />
        <ToolbarButton icon={ListOrdered} label="Numbered list" active={editor.isActive('orderedList')} disabled={disabled} onClick={() => chain().toggleOrderedList().run()} />
        <ToolbarButton icon={Quote} label="Quote" active={editor.isActive('blockquote')} disabled={disabled} onClick={() => chain().toggleBlockquote().run()} />
        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
        <ToolbarButton icon={Undo2} label="Undo" disabled={disabled || !editor.can().undo()} onClick={() => chain().undo().run()} />
        <ToolbarButton icon={Redo2} label="Redo" disabled={disabled || !editor.can().redo()} onClick={() => chain().redo().run()} />
      </div>
      <EditorContent editor={editor} />
    </div>
  )
}
