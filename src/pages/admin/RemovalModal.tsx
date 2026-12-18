import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { ContentType } from '../../api/admin-reports'
import { HttpApiError } from '../../api/client'
import { Button, Modal, Textarea, toast } from '../../components/ui'
import { useContentRemoval } from '../../hooks/use-admin-reports'
import { LIMITS } from '../../lib/utils'

interface RemovalModalProps {
  contentType: ContentType
  contentId: string
  onClose: () => void
  onDone?: () => void
}

const contentLabels = { ARTICLE: 'Bài viết', COMMENT: 'Bình luận', QUESTION: 'Câu hỏi' }

export function RemovalModal({ contentType, contentId, onClose, onDone }: RemovalModalProps) {
  const navigate = useNavigate()
  const [reason, setReason] = useState('')
  const removal = useContentRemoval()
  const message = removal.error instanceof HttpApiError ? removal.error.fieldError('reason') : undefined
  const invalid = !reason.trim() || reason.length > LIMITS.reason

  async function confirm() {
    if (invalid || removal.isPending) return
    try {
      await removal.mutateAsync({ contentType, contentId, reason: reason.trim() })
    } catch {
      // The input below shows the server error and preserves the draft for a retry.
      return
    }
    toast.success('Đã gỡ nội dung và ghi nhật ký kiểm duyệt.', {
      label: 'Xem nhật ký', onClick: () => navigate('/admin/audit-logs'),
    })
    onDone?.()
    onClose()
  }

  return (
    <Modal open onClose={() => { if (!removal.isPending) onClose() }} title="Xác nhận gỡ nội dung vi phạm" tone="danger"
      footer={<>
        <Button variant="outline" disabled={removal.isPending} onClick={onClose}>Huỷ</Button>
        <Button variant="danger" disabled={invalid} loading={removal.isPending} onClick={confirm}>Xác nhận gỡ vĩnh viễn</Button>
      </>}>
      <div className="space-y-4 text-body-md">
        <p className="break-words font-semibold">{contentLabels[contentType]} #{contentId}</p>
        <p>Thao tác này không thể hoàn tác. Tất cả {contentType === 'COMMENT' ? 'phản hồi bên dưới' : 'bình luận và phản hồi'}, ảnh liên quan và lịch sử chỉnh sửa sẽ không còn truy cập được.</p>
        <Textarea label="Lý do kiểm duyệt (ghi vào nhật ký)" required value={reason} max={LIMITS.reason} maxLength={LIMITS.reason}
          disabled={removal.isPending} error={message ?? removal.error?.message}
          onChange={(event) => {
            setReason(event.target.value)
            if (removal.isError) removal.reset()
          }} />
      </div>
    </Modal>
  )
}
