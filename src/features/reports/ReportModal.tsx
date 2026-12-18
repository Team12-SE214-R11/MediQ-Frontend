import { useState } from 'react'
import type { ApiReportTargetType } from '../../api/client'
import { Button, ErrorBanner, Modal, Textarea, toast } from '../../components/ui'
import { useSubmitReport } from '../../hooks/useReports'
import { LIMITS } from '../../lib/utils'
import { REPORT_REASONS, composeReportReason, mapReportError } from './report-utils'

export type ReportModalProps = {
  open: boolean
  onClose: () => void
  targetType: ApiReportTargetType
  targetId: string
  targetLabel?: string
}

export function ReportModal({ open, onClose, targetType, targetId, targetLabel }: ReportModalProps) {
  const [category, setCategory] = useState<string>(REPORT_REASONS[0])
  const [details, setDetails] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [bannerError, setBannerError] = useState<string | null>(null)
  const submitReport = useSubmitReport()

  const resetForm = () => {
    setCategory(REPORT_REASONS[0])
    setDetails('')
    setReasonError(null)
    setBannerError(null)
    submitReport.reset()
  }

  const handleClose = () => {
    if (submitReport.isPending) return
    resetForm()
    onClose()
  }

  const submit = async () => {
    setReasonError(null)
    setBannerError(null)
    const composed = composeReportReason(category, details)
    if (composed.error) {
      setReasonError(composed.error)
      return
    }
    try {
      await submitReport.mutateAsync({
        targetType,
        targetId,
        reason: composed.reason,
      })
      toast.success('Đã gửi báo cáo. Ban Quản trị sẽ xem xét.')
      resetForm()
      onClose()
    } catch (err) {
      const mapped = mapReportError(err)
      setReasonError(mapped.reasonError)
      setBannerError(mapped.banner)
    }
  }

  const maxDetails = Math.max(100, LIMITS.reason - (category.length + 3))

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Báo cáo vi phạm"
      size="sm"
      footer={
        <>
          <Button variant="outline" disabled={submitReport.isPending} onClick={handleClose}>
            Huỷ
          </Button>
          <Button variant="danger" loading={submitReport.isPending} onClick={() => void submit()}>
            Gửi báo cáo
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {targetLabel && (
          <p className="text-body-md text-neutral-700">
            Đối tượng báo cáo: <span className="font-semibold text-neutral-900">{targetLabel}</span>
          </p>
        )}
        {bannerError && <ErrorBanner message={bannerError} />}
        <fieldset className="space-y-1">
          <legend className="mb-2 text-body-md font-medium text-neutral-900">
            Lý do vi phạm <span className="text-danger-600" aria-hidden>*</span>
          </legend>
          {REPORT_REASONS.map((option) => (
            <label
              key={option}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 text-body-md hover:bg-neutral-100"
            >
              <input
                type="radio"
                name={`report-category-${targetId}`}
                checked={category === option}
                onChange={() => {
                  setCategory(option)
                  setReasonError(null)
                  setBannerError(null)
                }}
                className="size-[18px] shrink-0 accent-primary-700"
              />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
        <Textarea
          label={category === 'Khác' ? 'Mô tả chi tiết' : 'Mô tả chi tiết (không bắt buộc)'}
          required={category === 'Khác'}
          value={details}
          onChange={(e) => {
            setDetails(e.target.value)
            if (reasonError) setReasonError(null)
          }}
          max={maxDetails}
          error={reasonError}
          placeholder="Mô tả ngắn gọn nội dung vi phạm…"
        />
        <div className="space-y-1 text-caption text-neutral-700">
          {targetType !== 'ACCOUNT' && (
            <p>Ảnh đính kèm trong nội dung bị báo cáo sẽ tự động được gửi kèm để Ban Quản trị đối chiếu.</p>
          )}
          <p>Danh tính người báo cáo không được tiết lộ cho bên bị báo cáo.</p>
        </div>
      </div>
    </Modal>
  )
}
