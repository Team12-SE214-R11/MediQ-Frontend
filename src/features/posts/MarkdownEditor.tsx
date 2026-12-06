import {
  AlertTriangle,
  Bold,
  Code2,
  Eye,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Loader2,
  PenLine,
  Quote,
  Table2,
  UploadCloud,
} from 'lucide-react'
import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from 'react'
import { Markdown } from '../../components/domain'
import { Button, IconButton } from '../../components/ui'
import { LIMITS, cn } from '../../lib/utils'
import { type ImageUploadHandler, defaultImageUpload } from './image-upload'
import {
  type MarkdownAction,
  type TextEditResult,
  applyMarkdownFormat,
  insertImageMarkdown,
  sanitizeImageAlt,
} from './markdown-utils'

export interface MarkdownEditorProps {
  id?: string
  label?: string
  required?: boolean
  value: string
  onChange: (value: string) => void
  onImageUpload?: ImageUploadHandler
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
  onImageUpload = defaultImageUpload,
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
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const [mode, setMode] = useState<'write' | 'preview'>('write')
  const [dragOver, setDragOver] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadStatus, setUploadStatus] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)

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

  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files)
    if (list.length === 0 || disabled) return
    setUploadError(null)
    setUploading(true)
    let latestValue = value
    let cursorStart = textareaRef.current?.selectionStart ?? latestValue.length
    let cursorEnd = textareaRef.current?.selectionEnd ?? latestValue.length

    try {
      for (const file of list) {
        setUploadStatus(`Đang tải ảnh "${file.name}"…`)
        const url = await onImageUpload(file)
        const edited = insertImageMarkdown(
          latestValue,
          cursorStart,
          cursorEnd,
          url,
          sanitizeImageAlt(file.name),
        )
        latestValue = edited.value
        cursorStart = edited.selectionStart
        cursorEnd = edited.selectionEnd
      }
      onChange(latestValue)
      setMode('write')
      setUploadStatus(`Đã chèn ${list.length} ảnh vào nội dung.`)
      requestAnimationFrame(() => {
        const target = textareaRef.current
        if (!target) return
        target.focus()
        target.setSelectionRange(cursorStart, cursorEnd)
      })
    } catch (err) {
      setUploadStatus(null)
      setUploadError(err instanceof Error ? err.message : 'Không tải được ảnh lên. Vui lòng thử lại.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault()
    setDragOver(false)
    if (disabled || uploading) return
    if (e.dataTransfer.files?.length) {
      void uploadFiles(e.dataTransfer.files)
    }
  }

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (disabled || uploading) return
    const imageFiles = Array.from(e.clipboardData.files).filter((file) => file.type.startsWith('image/'))
    if (imageFiles.length > 0) {
      e.preventDefault()
      void uploadFiles(imageFiles)
    }
  }

  const displayError = error ?? uploadError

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
          error ? 'border-danger-600' : dragOver ? 'border-primary-500 ring-3 ring-primary-500/15' : 'border-neutral-500',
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
                  'touch-target inline-flex h-9 items-center gap-1.5 rounded-sm px-3 text-body-md font-semibold transition-colors duration-150',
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
                  'touch-target inline-flex h-9 items-center gap-1.5 rounded-sm px-3 text-body-md font-semibold transition-colors duration-150',
                  mode === 'preview' ? 'bg-white text-primary-700 shadow-sm' : 'text-neutral-700 hover:text-neutral-900',
                )}
              >
                <Eye className="size-4" aria-hidden />
                Xem trước
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                icon={<ImagePlus className="size-4" />}
                loading={uploading}
                disabled={disabled || uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                Chọn ảnh từ máy tính
              </Button>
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
                  className="size-9 md:size-10"
                  onClick={() => handleFormat(action)}
                >
                  <Icon className="size-[18px]" aria-hidden />
                </IconButton>
              ))}
              <span className="mx-1 h-5 w-px bg-neutral-300" aria-hidden />
              <IconButton
                label="Chèn ảnh (upload)"
                disabled={disabled || uploading}
                className="size-9 md:size-10"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="size-[18px]" aria-hidden />
              </IconButton>
            </div>
          )}
        </div>

        {/* Hidden file input for toolbar + dropzone */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          hidden
          disabled={disabled || uploading}
          aria-label={`Chọn ảnh chèn vào Markdown (tối đa ${LIMITS.fileSizeMB} MB)`}
          onChange={(e) => {
            if (e.target.files) void uploadFiles(e.target.files)
          }}
        />

        {/* Body: Write textarea or Preview surface */}
        {mode === 'write' ? (
          <div
            onDragOver={(e) => {
              e.preventDefault()
              if (!disabled) setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className="relative"
          >
            <textarea
              ref={textareaRef}
              id={editorId}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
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
          </div>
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

        {/* Dedicated Drag & Drop Image Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault()
            if (!disabled) setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={cn(
            'flex flex-wrap items-center justify-between gap-3 border-t border-dashed px-3 py-2.5 text-caption transition-colors duration-150',
            dragOver ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-neutral-300 bg-neutral-50 text-neutral-700',
          )}
        >
          <span className="inline-flex items-center gap-2">
            {uploading ? (
              <Loader2 className="size-4 animate-spin text-primary-600" aria-hidden />
            ) : (
              <UploadCloud className="size-4 text-primary-600" aria-hidden />
            )}
            <span>
              Kéo thả hoặc dán ảnh vào trình soạn thảo để chèn tự động (JPEG, PNG, WEBP, GIF tĩnh; tối đa {LIMITS.fileSizeMB} MB).
            </span>
          </span>
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => fileInputRef.current?.click()}
            className="touch-target font-semibold text-primary-600 underline-offset-4 hover:underline disabled:text-neutral-400"
          >
            Tải ảnh lên
          </button>
        </div>
      </div>

      {/* Upload live feedback + Field help/error/counter */}
      {uploadStatus && !uploadError && (
        <p role="status" aria-live="polite" className="mt-1.5 text-caption text-teal-700">
          {uploadStatus}
        </p>
      )}

      {(hint || displayError || max !== undefined) && (
        <div className="mt-1.5 flex items-start justify-between gap-3 text-caption">
          <p
            id={helpId}
            className={displayError ? 'flex items-center gap-1 text-danger-700' : 'text-neutral-500'}
            role={displayError ? 'alert' : undefined}
          >
            {displayError && <AlertTriangle className="size-3.5 shrink-0" aria-hidden />}
            {displayError ?? hint}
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
