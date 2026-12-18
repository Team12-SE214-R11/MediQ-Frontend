import { ArrowLeft, Check, Maximize2, RefreshCw, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import type { ReviewInput, VerificationDetail, VerificationFilters } from '../../api/admin-verifications'
import { HttpApiError, type LicenseFileDto, type VerificationHistoryEntry } from '../../api/client'
import { StatusBadge } from '../../components/domain'
import { Button, Card, ErrorBanner, IconButton, InfoBox, Modal, Select, Tabs, Textarea, toast } from '../../components/ui'
import { useApplicantHistory, useCertificatePreview, useExpired, useReviewDecision, useVerificationDetail, useVerificationQueue } from '../../hooks/use-admin-verifications'
import { LIMITS, cn, formatDateTime } from '../../lib/utils'
import { AdminError, AdminLoading, AdminPagination, PageTitle, QueuePagination, Table, TableCell } from './Shared'

const STATUSES = [
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'APPROVED', label: 'Đã duyệt' },
  { value: 'REJECTED', label: 'Bị từ chối' },
  { value: 'REVOKED', label: 'Đã thu hồi' },
  { value: 'CANCELLED', label: 'Đã huỷ' },
] satisfies Array<{ value: VerificationDetail['status']; label: string }>
const TYPES = [
  { value: 'NEW', label: 'Nộp lần đầu' },
  { value: 'RESUBMISSION', label: 'Nộp lại' },
  { value: 'UPDATE', label: 'Cập nhật' },
] satisfies Array<{ value: VerificationDetail['type']; label: string }>

function readFilters(params: URLSearchParams) {
  const page = Number(params.get('page'))
  const status = STATUSES.find((item) => item.value === params.get('status'))?.value ?? 'PENDING'
  const type = TYPES.find((item) => item.value === params.get('type'))?.value
  return { page: Number.isSafeInteger(page) && page > 0 ? page : 1, status, type } satisfies VerificationFilters
}

function queueSearch({ page, status, type }: VerificationFilters) {
  const params = new URLSearchParams()
  if (page && page > 1) params.set('page', String(page))
  if (status && status !== 'PENDING') params.set('status', status)
  if (type) params.set('type', type)
  return params.size ? `?${params}` : ''
}

export function VerificationQueuePage() {
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const queue = useVerificationQueue(filters)
  return (
    <>
      <PageTitle>Hàng đợi thẩm định hồ sơ bác sĩ</PageTitle>
      <Tabs items={STATUSES} value={filters.status} onChange={(status) => setParams(queueSearch({ status, type: filters.type }))} />
      <div className="my-4 flex flex-wrap items-center justify-between gap-3">
        <Select label="Loại" value={filters.type ?? ''} onChange={(event) => {
          const type = TYPES.find((item) => item.value === event.target.value)?.value
          setParams(queueSearch({ status: filters.status, type }))
        }}>
          <option value="">Tất cả</option>
          {TYPES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </Select>
        <Button variant="outline" icon={<RefreshCw className="size-4" />} loading={queue.isFetching} onClick={() => queue.refetch()}>Làm mới</Button>
      </div>
      {queue.isPending ? <AdminLoading /> : queue.isError ? <AdminError error={queue.error} retry={() => queue.refetch()} /> : (
        <>
          <Table head={['Ứng viên', 'Loại hồ sơ', 'Chuyên khoa', 'Ngày nộp', '']} empty={!queue.data.items.length}>
            {queue.data.items.map((item) => (
              <tr key={item.requestId} className="hover:bg-neutral-50">
                <TableCell>
                  <span className="block font-semibold wrap-anywhere">{item.applicant.displayName}</span>
                  <span className="text-caption text-neutral-700">#{item.requestId.slice(0, 8)}{item.licenseNumberMasked && ` · CCHN ${item.licenseNumberMasked}`}</span>
                </TableCell>
                <TableCell><StatusBadge status={item.type} /></TableCell>
                <TableCell>{item.specialty ?? '—'}</TableCell>
                <TableCell>{formatDateTime(item.submittedAt)}</TableCell>
                <TableCell>
                  <Link to={`/admin/verifications/${encodeURIComponent(item.requestId)}${queueSearch(filters)}`}
                    aria-label={'Xem hồ sơ của ' + item.applicant.displayName}
                    className="inline-flex h-10 items-center rounded-md border border-primary-700 px-4 font-semibold text-primary-700 hover:bg-primary-50">
                    Xem
                  </Link>
                </TableCell>
              </tr>
            ))}
          </Table>
          <QueuePagination data={queue.data} />
        </>
      )}
    </>
  )
}


function CertificatePreview({ file, refresh }: { file: LicenseFileDto; refresh: () => void }) {
  const { src, failed, onError } = useCertificatePreview(file)
  const [zoom, setZoom] = useState(1)
  const [angle, setAngle] = useState(0)
  const [full, setFull] = useState(false)
  if (failed) return <ErrorBanner message="Không thể mở ảnh hoặc liên kết đã hết hạn. Tải lại hồ sơ để lấy liên kết mới." onRetry={refresh} />
  if (!src) return <AdminLoading />
  const rotated = angle % 180 !== 0
  const viewer = (
    <>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Công cụ ảnh">
        <IconButton label="Thu nhỏ" disabled={zoom <= 0.5} onClick={() => setZoom(zoom - 0.5)}><ZoomOut className="size-5" /></IconButton>
        <span className="w-14 text-center font-semibold tabular-nums">{zoom * 100}%</span>
        <IconButton label="Phóng to" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.5)}><ZoomIn className="size-5" /></IconButton>
        <IconButton label="Xoay 90 độ" onClick={() => setAngle((angle + 90) % 360)}><RotateCw className="size-5" /></IconButton>
        <Button variant="ghost" size="sm" onClick={() => { setZoom(1); setAngle(0) }}>Đặt lại</Button>
        {!full && <IconButton label="Toàn màn hình" onClick={() => setFull(true)}><Maximize2 className="size-5" /></IconButton>}
      </div>
      <div className={cn('mt-2 overflow-auto rounded-md bg-primary-950', full ? 'h-[55dvh]' : 'h-[min(480px,50dvh)]')}>
        <div className="m-auto grid grid-cols-1 grid-rows-1 place-items-center overflow-hidden [container-type:size]" style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
          <img src={src} referrerPolicy="no-referrer" onError={onError} alt="Ảnh minh chứng hành nghề"
            className={cn('max-w-none object-contain', rotated ? 'h-[100cqw] w-[100cqh]' : 'size-full')} style={{ transform: `rotate(${angle}deg)` }} />
        </div>
      </div>
    </>
  )
  return full ? <Modal open size="lg" title="Ảnh minh chứng" onClose={() => setFull(false)}>{viewer}</Modal> : viewer
}

function Certificates({ files, refresh }: { files: LicenseFileDto[]; refresh: () => void }) {
  const [index, setIndex] = useState(0)
  const [retry, setRetry] = useState(0)
  const file = files[index] ?? files[0]
  return (
    <Card className="min-w-0 space-y-3 lg:col-span-2">
      <h2 className="text-h4 font-semibold">Minh chứng hành nghề</h2>
      {files.length > 1 && <div className="flex flex-wrap gap-2">
        {files.map(({ id }, i) => <Button key={id} size="sm" variant={id === file.id ? 'primary' : 'outline'}
          aria-pressed={file.id === id} onClick={() => setIndex(i)}>Tệp {i + 1}</Button>)}
      </div>}
      {!file || file.purgedAt ? <InfoBox>Không còn tệp minh chứng được lưu giữ.</InfoBox> : !file.downloadUrl ? (
        <ErrorBanner message="Tệp minh chứng hiện không khả dụng." onRetry={refresh} />
      ) : (
        <>
          <p className="text-caption wrap-anywhere text-neutral-700">{file.originalFilename} · Tải lên {formatDateTime(file.uploadedAt)}</p>
          <CertificatePreview key={`${file.id}:${file.downloadUrlExpiresAt}:${retry}`} file={file} refresh={() => { setRetry(retry + 1); refresh() }} />
        </>
      )}
    </Card>
  )
}

const EVENTS: Record<VerificationHistoryEntry['action'], string> = {
  SUBMITTED: 'Nộp hồ sơ', APPROVED: 'Phê duyệt', REJECTED: 'Từ chối', REOPENED: 'Mở lại', REVOKED: 'Thu hồi', CANCELLED: 'Huỷ hồ sơ',
}

function ApplicantHistory({ accountId }: { accountId: string }) {
  const [page, setPage] = useState(1)
  const history = useApplicantHistory(accountId, page)
  return (
    <Card className="mt-6 space-y-3">
      <h2 className="text-h4 font-semibold">Lịch sử hồ sơ của ứng viên</h2>
      {history.isPending ? <AdminLoading /> : history.isError ? <AdminError error={history.error} retry={() => history.refetch()} /> : (
        <>
          {!history.data.items.length && <p>Chưa có lịch sử.</p>}
          <ol className="divide-y divide-neutral-200 text-body-md wrap-anywhere">
            {history.data.items.map((entry) => (
              <li key={entry.id} className="py-2">
                <span className="text-neutral-700 tabular-nums">{formatDateTime(entry.occurredAt)}</span> · #{entry.requestId.slice(0, 8)} · <strong>{EVENTS[entry.action]}</strong>
                {entry.reviewer && ` · ${entry.reviewer.displayName}`}
                {entry.reason && <p className="whitespace-pre-wrap">{entry.reason}</p>}
              </li>
            ))}
          </ol>
          <AdminPagination data={history.data} onChange={setPage} />
        </>
      )}
    </Card>
  )
}

const DECISIONS = {
  approve: { title: 'Phê duyệt hồ sơ', confirm: 'Xác nhận phê duyệt', done: 'Đã phê duyệt hồ sơ', effect: 'Thông tin chuyên môn sẽ được cập nhật trên hồ sơ bác sĩ.' },
  reject: { title: 'Từ chối hồ sơ', confirm: 'Xác nhận từ chối', done: 'Đã từ chối hồ sơ', effect: 'Người nộp sẽ nhận được lý do từ chối.' },
  reopen: { title: 'Mở lại hồ sơ', confirm: 'Xác nhận mở lại', done: 'Đã mở lại hồ sơ', effect: 'Hồ sơ sẽ trở về hàng đợi chờ duyệt.' },
  revoke: { title: 'Thu hồi xác minh bác sĩ', confirm: 'Xác nhận thu hồi', done: 'Đã thu hồi xác minh', effect: 'Tài khoản sẽ mất quyền bác sĩ và huy hiệu xác minh. Các hồ sơ đang chờ duyệt của tài khoản này sẽ bị huỷ.' },
}

type ReviewProps = { detail: VerificationDetail; refresh: () => void }
type Action = ReviewInput['action']

function DecisionDialog({ detail, action, onClose }: { detail: VerificationDetail; action: Action; onClose: () => void }) {
  const navigate = useNavigate()
  const decision = useReviewDecision(detail.requestId)
  const saving = useRef(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string>()
  const message = DECISIONS[action]
  const requiresReason = action === 'reject' || action === 'revoke'
  const submit = async () => {
    if (saving.current) return
    if (requiresReason && !reason.trim()) {
      setReasonError('Vui lòng nhập lý do.')
      return
    }
    saving.current = true
    try {
      await decision.mutateAsync(requiresReason ? { action, reason } : { action })
      onClose()
      toast.success(message.done, { label: 'Xem nhật ký', onClick: () => navigate('/admin/audit-logs') })
    } catch (error) {
      if (error instanceof HttpApiError && [404, 409].includes(error.status)) {
        onClose()
        toast.error(error.message)
      } else if (error instanceof HttpApiError && requiresReason) setReasonError(error.fieldError('reason'))
    } finally {
      saving.current = false
    }
  }
  return (
    <Modal open size="sm" title={message.title} tone={requiresReason ? 'danger' : 'neutral'} onClose={() => { if (!saving.current) onClose() }}
      footer={<>
        <Button variant="outline" onClick={onClose} disabled={decision.isPending}>Huỷ</Button>
        <Button variant={requiresReason ? 'danger' : 'primary'} loading={decision.isPending} onClick={submit}>{message.confirm}</Button>
      </>}>
      <div className="space-y-4 wrap-anywhere">
        <p><strong>{detail.applicant.displayName}</strong> · #{detail.requestId}</p>
        <p>{message.effect}</p>
        {decision.error && !reasonError && <ErrorBanner message={decision.error.message} />}
        {requiresReason && <Textarea required label={action === 'reject' ? 'Lý do từ chối' : 'Lý do thu hồi'} error={reasonError}
          max={LIMITS.reason} maxLength={LIMITS.reason} value={reason} disabled={decision.isPending}
          onChange={(event) => { setReason(event.target.value); setReasonError(undefined); decision.reset() }} />}
      </div>
    </Modal>
  )
}

function ReviewPanel({ detail }: { detail: VerificationDetail }) {
  const [action, setAction] = useState<Action>()
  const { status, applicant, licenseFilesPurgeAt, certificateFiles } = detail
  const expired = useExpired(licenseFilesPurgeAt)
  const retained = certificateFiles.length > 0 && certificateFiles.every((f) => !f.purgedAt) && !expired
  // A background refresh or the retention timer can invalidate an open decision.
  if ((action === 'approve' && applicant.status !== 'ACTIVE') ||
      (action === 'revoke' && applicant.role !== 'VERIFIED_DOCTOR') ||
      (action === 'reopen' && !retained)) setAction(undefined)
  return (
    <Card className="mt-6 space-y-3 wrap-anywhere">
      <h2 className="text-h4 font-semibold">Quyết định thẩm định</h2>
      {detail.decidedAt && <p>{formatDateTime(detail.decidedAt)}{detail.reviewer && ` · ${detail.reviewer.displayName}`}</p>}
      {detail.rejectionReason && <p className="whitespace-pre-wrap">Lý do từ chối: {detail.rejectionReason}</p>}
      {detail.revocationReason && <p className="whitespace-pre-wrap">Lý do thu hồi: {detail.revocationReason}</p>}
      {status === 'PENDING' && (
        <>
          {applicant.status === 'SUSPENDED' && <InfoBox tone="warning">Tài khoản đang bị đình chỉ nên chưa thể phê duyệt.</InfoBox>}
          <div className="flex flex-wrap gap-3">
            <Button disabled={applicant.status !== 'ACTIVE'} icon={<Check className="size-4" />} onClick={() => setAction('approve')}>Phê duyệt</Button>
            <Button variant="danger" icon={<X className="size-4" />} onClick={() => setAction('reject')}>Từ chối</Button>
          </div>
        </>
      )}
      {status === 'REJECTED' && (retained ? <Button variant="secondary" onClick={() => setAction('reopen')}>Mở lại</Button>
        : <InfoBox>Không thể mở lại vì minh chứng không còn trong thời gian lưu giữ.</InfoBox>)}
      {status === 'APPROVED' && applicant.role === 'VERIFIED_DOCTOR' && (
        <Button variant="danger" onClick={() => setAction('revoke')}>Thu hồi xác minh</Button>
      )}
      {action && <DecisionDialog detail={detail} action={action} onClose={() => setAction(undefined)} />}
    </Card>
  )
}

function VerificationContent({ detail, refresh }: ReviewProps) {
  const { applicant } = detail
  if (applicant.status === 'DELETED') return <InfoBox>Dữ liệu cá nhân của ứng viên đã được xoá.</InfoBox>
  const info: Array<[string, ReactNode]> = [
    ['Tài khoản', <span key="account" className="inline-flex flex-wrap items-center gap-2">@{applicant.username} <StatusBadge status={applicant.status} /></span>],
    ['Email', applicant.email], ['Số CCHN', detail.licenseNumber], ['Chuyên khoa', detail.specialty], ['Chức danh', detail.professionalTitle],
    ['Nơi công tác', detail.workplace], ['Năm bắt đầu', detail.practiceStartYear], ['Ngày nộp', formatDateTime(detail.submittedAt)],
    ['Đồng ý công khai', `${formatDateTime(detail.consentedAt)} · ${detail.consentVersion}`],
  ]
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-3">
        <Certificates files={detail.certificateFiles} refresh={refresh} />
        <Card className="min-w-0 space-y-3">
          <h2 className="text-h4 font-semibold">Thông tin chuyên môn</h2>
          <dl className="space-y-3 text-body-md wrap-anywhere">
            {info.map(([label, value]) => <div key={label}><dt className="text-neutral-700">{label}</dt><dd className="font-semibold">{value ?? '—'}</dd></div>)}
          </dl>
          {applicant.verifiedDoctor && <Link to={`/doctors/${encodeURIComponent(applicant.id)}`} className="block font-semibold text-primary-700 hover:underline">Xem hồ sơ bác sĩ</Link>}
        </Card>
      </div>
      <ReviewPanel key={`${detail.status}:${detail.licenseFilesPurgeAt}`} detail={detail} />
      <ApplicantHistory accountId={applicant.id} />
    </>
  )
}

export function VerificationDetailPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const detail = useVerificationDetail(id ?? '')
  return (
    <>
      <PageTitle action={<Link to={`/admin/verifications${queueSearch(readFilters(params))}`}
        className="inline-flex items-center gap-2 font-semibold text-primary-700 hover:underline"><ArrowLeft className="size-4" />Quay lại</Link>}>
        <span className="flex flex-wrap items-center gap-3 wrap-anywhere">
          <span title={id}>Hồ sơ #{id?.slice(0, 8)}</span>
          {detail.data && <>
            {detail.data.applicant.status !== 'DELETED' && <span>{detail.data.applicant.displayName}</span>}
            <StatusBadge status={detail.data.status} /><StatusBadge status={detail.data.type} />
          </>}
        </span>
      </PageTitle>
      {detail.isPending ? <AdminLoading /> : detail.isError ? <AdminError error={detail.error} retry={() => detail.refetch()} /> : (
        <VerificationContent key={id} detail={detail.data} refresh={() => detail.refetch()} />
      )}
    </>
  )
}
