import {
  AlertTriangle,
  Bold,
  Code2,
  Eye,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  PenLine,
  Quote,
  Table2,
} from 'lucide-react'
import {
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from 'react'
import { Markdown } from '../../components/domain'
import { IconButton } from '../../components/ui'
import { cn } from '../../lib/utils'
import {
  type MarkdownAction,
  type TextEditResult,
  applyMarkdownFormat,
} from './markdown-utils'

export interface MarkdownEditorProps {
  id?: string
  label?: string
  required?: boolean
  value: string
  onChange: (value: string) => void
  max?: number
  hint?: ReactNode
  error?: string | null
  placeholder?: string
  minHeightClass?: string
  disabled?: boolean
}

const TOOLBAR_ITEMS: Array<{
  action: MarkdownAction
  label: string
  icon: typeof Bold
}> = [
  { action: 'bold', label: 'Đậm (Ctrl+B)', icon: Bold },
  { action: 'italic', label: 'Nghiêng (Ctrl+I)', icon: Italic },
  { action: 'h2', label: 'Tiêu đề H2', icon: Heading2 },
  { action: 'h3', label: 'Tiêu đề H3', icon: Heading3 },
  { action: 'ul', label: 'Danh sách gạch đầu dòng', icon: List },
  { action: 'ol', label: 'Danh sách đánh số', icon: ListOrdered },
  { action: 'quote', label: 'Khối trích dẫn', icon: Quote },
  { action: 'code', label: 'Khối mã / công thức', icon: Code2 },
  { action: 'table', label: 'Chèn bảng chỉ số', icon: Table2 },
]

export function MarkdownEditor({
  id,
  label,
  required,
  value,
  onChange,
  max,
  hint,
  error,
  placeholder = 'Nhập nội dung Markdown…',
  minHeightClass = 'min-h-60',
  disabled,
}: MarkdownEditorProps) {
  const autoId = useId()
  const editorId = id ?? autoId
  const helpId = `${editorId}-help`
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const [mode, setMode] = useState<'write' | 'preview'>('write')

  const applyEdit = (compute: (start: number, end: number) => TextEditResult) => {
    const el = textareaRef.current
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    const next = compute(start, end)
    onChange(next.value)
    requestAnimationFrame(() => {
      const target = textareaRef.current
      if (!target) return
      target.focus()
      target.setSelectionRange(next.selectionStart, next.selectionEnd)
    })
  }

  const handleFormat = (action: MarkdownAction) => {
    if (disabled || mode !== 'write') return
    applyEdit((start, end) => applyMarkdownFormat(value, start, end, action))
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled) return
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const key = e.key.toLowerCase()
      if (key === 'b') {
        e.preventDefault()
        handleFormat('bold')
      } else if (key === 'i') {
        e.preventDefault()
        handleFormat('italic')
      }
    }
  }


  return (
    <div>
      {label && (
        <label htmlFor={editorId} className="mb-2 block text-body-md font-medium text-neutral-900">
          {label} {required && <span className="text-danger-600" aria-hidden>*</span>}
        </label>
      )}

      <div
        className={cn(
          // overflow-clip, không phải hidden: hidden biến khung thành vùng cuộn và làm thanh sticky bên trong bị đẩy xuống che ô nhập.
          'overflow-clip rounded-md border bg-white transition-colors duration-150',
          error ? 'border-danger-600' : 'border-neutral-500',
        )}
      >
        {/* Header: Mode tabs (Write / Preview) + Sticky Formatting Toolbar */}
        <div className="sticky top-14 z-10 border-b border-neutral-200 bg-neutral-50 md:top-16">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-2 py-1.5">
            <div role="tablist" aria-label="Chế độ trình soạn thảo" className="inline-flex gap-1 rounded-md bg-neutral-200/70 p-0.5">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'write'}
                onClick={() => setMode('write')}
                className={cn(
                  'touch-target inline-flex h-11 items-center gap-1.5 rounded-sm px-3 text-body-md font-semibold transition-colors duration-150 md:h-9',
                  mode === 'write' ? 'bg-white text-primary-700 shadow-sm' : 'text-neutral-700 hover:text-neutral-900',
                )}
              >
                <PenLine className="size-4" aria-hidden />
                Soạn thảo
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'preview'}
                onClick={() => setMode('preview')}
                className={cn(
                  'touch-target inline-flex h-11 items-center gap-1.5 rounded-sm px-3 text-body-md font-semibold transition-colors duration-150 md:h-9',
                  mode === 'preview' ? 'bg-white text-primary-700 shadow-sm' : 'text-neutral-700 hover:text-neutral-900',
                )}
              >
                <Eye className="size-4" aria-hidden />
                Xem trước
              </button>
            </div>
          </div>

          {mode === 'write' && (
            <div
              role="toolbar"
              aria-label="Thanh công cụ định dạng Markdown"
              className="flex flex-wrap items-center gap-1 px-2 py-1"
            >
              {TOOLBAR_ITEMS.map(({ action, label: itemLabel, icon: Icon }) => (
                <IconButton
                  key={action}
                  label={itemLabel}
                  disabled={disabled}
                  className="size-11 md:size-10"
                  onClick={() => handleFormat(action)}
                >
                  <Icon className="size-[18px]" aria-hidden />
                </IconButton>
              ))}
            </div>
          )}
        </div>

        {/* Body: Write textarea or Preview surface */}
        {mode === 'write' ? (
          <textarea
            ref={textareaRef}
            id={editorId}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            required={required}
            disabled={disabled}
            aria-invalid={!!error}
            aria-describedby={helpId}
            placeholder={placeholder}
            className={cn(
              'block w-full resize-y border-0 bg-transparent px-3 py-3 font-sans text-body-lg text-neutral-900 placeholder:text-neutral-500 focus:outline-none md:text-body-md',
              minHeightClass,
            )}
          />
        ) : (
          <div
            id={editorId}
            tabIndex={0}
            aria-label="Xem trước nội dung Markdown"
            className={cn('bg-white px-4 py-4 md:px-6', minHeightClass)}
          >
            {value.trim() ? (
              <Markdown>{value}</Markdown>
            ) : (
              <p className="text-body-md text-neutral-500">Chưa có nội dung để xem trước. Chuyển sang tab Soạn thảo để nhập văn bản.</p>
            )}
          </div>
        )}
      </div>

      {(hint || error || max !== undefined) && (
        <div className="mt-1.5 flex items-start justify-between gap-3 text-caption">
          <p
            id={helpId}
            className={error ? 'flex items-center gap-1 text-danger-700' : 'text-neutral-500'}
            role={error ? 'alert' : undefined}
          >
            {error && <AlertTriangle className="size-3.5 shrink-0" aria-hidden />}
            {error ?? hint}
          </p>
          {max !== undefined && (
            <span className={cn('shrink-0 tabular-nums', value.length > max ? 'text-danger-700' : 'text-neutral-500')}>
              {value.length.toLocaleString('vi-VN')}/{max.toLocaleString('vi-VN')}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
