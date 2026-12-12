import { ImagePlus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../components/ui'
import { LIMITS, cn, validateImageUploadFile } from '../../lib/utils'

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function CertificateFilePicker({
  files,
  onChange,
  max = LIMITS.verificationFiles,
  disabled = false,
  error,
}: {
  files: File[]
  onChange: (next: File[]) => void
  max?: number
  disabled?: boolean
  error?: string | null
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const full = files.length >= max

  const previews = useMemo(
    () => files.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [files],
  )

  useEffect(() => {
    return () => {
      for (const item of previews) URL.revokeObjectURL(item.url)
    }
  }, [previews])

  const addFiles = (list: FileList | null) => {
    if (!list || list.length === 0 || disabled) return
    setLocalError(null)
    const incoming = Array.from(list)
    if (files.length + incoming.length > max) {
      setLocalError(`Chỉ được tải lên tối đa ${max} ảnh chứng chỉ. Hãy bỏ bớt lựa chọn.`)
      return
    }
    const valid: File[] = []
    for (const file of incoming) {
      const invalid = validateImageUploadFile(file)
      if (invalid) {
        setLocalError(invalid.message)
        continue
      }
      valid.push(file)
    }
    if (valid.length > 0) {
      onChange([...files, ...valid])
    }
    if (inputRef.current) inputRef.current.value = ''
  }

  const displayError = localError ?? error

  return (
    <div>
      <p className="mb-2 text-body-md font-medium text-neutral-900">
        Ảnh chứng chỉ hành nghề <span className="font-normal text-neutral-700">({files.length}/{max})</span>
      </p>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled && !full) setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          if (!disabled && !full) addFiles(e.dataTransfer.files)
        }}
        className={cn(
          'rounded-md border-2 border-dashed p-4 text-center transition-colors duration-150',
          drag ? 'border-primary-500 bg-primary-50' : 'border-primary-400',
          (full || disabled) && 'border-neutral-300 bg-neutral-100',
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          hidden
          disabled={disabled || full}
          onChange={(e) => addFiles(e.target.files)}
          aria-label={`Tải lên ảnh chứng chỉ hành nghề (tối đa ${LIMITS.fileSizeMB} Megabytes mỗi ảnh)`}
        />
        <Button
          variant="outline"
          size="lg"
          icon={<ImagePlus className="size-5" />}
          disabled={disabled || full}
          onClick={() => inputRef.current?.click()}
          className="w-full md:w-auto"
        >
          Chọn ảnh chứng chỉ từ thiết bị
        </Button>
        <p className="mt-2 text-caption text-neutral-700">
          Kéo thả hoặc chọn từ 1 đến {max} ảnh. JPEG, PNG, WEBP, GIF tĩnh; tối đa {LIMITS.fileSizeMB}MB/tệp.
        </p>
      </div>

      {displayError && (
        <p role="alert" className="mt-2 text-caption text-danger-700">
          {displayError}
        </p>
      )}

      {previews.length > 0 && (
        <ul className="mt-3 space-y-2">
          {previews.map((item, i) => (
            <li
              key={`${item.file.name}-${item.file.size}-${i}`}
              className="flex items-center justify-between gap-3 rounded-md border border-neutral-200 bg-neutral-50 p-2"
            >
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={item.url}
                  alt={`Chứng chỉ số ${i + 1}`}
                  className="size-14 shrink-0 rounded-md border border-neutral-200 object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-body-md font-medium text-neutral-900">{item.file.name}</p>
                  <p className="text-caption text-neutral-700">{formatFileSize(item.file.size)}</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                className="text-danger-700"
                icon={<Trash2 className="size-4" />}
                onClick={() => onChange(files.filter((_, idx) => idx !== i))}
                aria-label={`Gỡ tệp ${item.file.name}`}
              >
                Gỡ
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
