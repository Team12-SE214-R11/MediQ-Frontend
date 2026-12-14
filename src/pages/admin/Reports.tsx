import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Check, ExternalLink, ShieldAlert, Trash2 } from 'lucide-react'
import type { ReportAction, ReportDetail, ReportStatus, ReportTargetType } from '../../api/admin-reports'
import { HttpApiError } from '../../api/client'
import { ImageGrid, StatusBadge } from '../../components/domain'
import { Button, Drawer, ErrorBanner, InfoBox, Select, Tabs, TextInput, toast } from '../../components/ui'
import { useAdminAccount } from '../../hooks/use-admin-accounts'
import { useReportedImages, useReportDetail, useReportQueue, useReportTransition } from '../../hooks/use-admin-reports'
import { formatDateTime, LIMITS } from '../../lib/utils'
import { useAuthStore } from '../../store/auth'
import { SuspendModal } from './Accounts'
import { RemovalModal } from './RemovalModal'
import { AdminError, AdminLoading, PageTitle, QueuePagination, Table, TableCell } from './Shared'

const statuses: { value: ReportStatus; label: string }[] = [
  { value: 'PENDING', label: 'Chờ xử lý' },
  { value: 'REVIEWING', label: 'Đang xem xét' },
  { value: 'RESOLVED', label: 'Đã giải quyết' },
  { value: 'REJECTED', label: 'Đã bác bỏ' },
]
const targets: Record<ReportTargetType, string> = {
  QUESTION: 'Câu hỏi', ARTICLE: 'Bài viết', COMMENT: 'Bình luận', ACCOUNT: 'Tài khoản',
}
const resultMessages: Record<ReportAction, string> = {
  review: 'Đã tiếp nhận xử lý.', resolve: 'Đã hoàn tất báo cáo.', reject: 'Đã bác bỏ báo cáo.', reopen: 'Đã mở lại báo cáo.',
}

export function ReportsQueuePage() {
  const [params, setParams] = useSearchParams()
  const [reason, setReason] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const status = statuses.find((item) => item.value === params.get('status'))?.value ?? 'PENDING'
  const targetType = (Object.keys(targets) as ReportTargetType[]).find((key) => key === params.get('targetType'))
  const relatedUserId = params.get('relatedUserId') || undefined
  const page = Number(params.get('page'))
  const queue = useReportQueue({
    page: Number.isSafeInteger(page) && page > 0 ? page : 1, size: LIMITS.pageSize, status, targetType, relatedUserId,
  })
  const query = reason.trim().toLocaleLowerCase('vi')
  const rows = queue.data?.items.filter((row) => row.reason.toLocaleLowerCase('vi').includes(query)) ?? []

  function changeFilter(name: string, value: string) {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next)
  }

  return (
    <>
      <PageTitle>Hàng đợi xử lý báo cáo vi phạm</PageTitle>
      <Tabs value={status} onChange={(value) => changeFilter('status', value)} items={statuses} />
      <div className="my-4 flex flex-wrap items-end gap-4">
        <Select label="Loại mục tiêu" value={targetType ?? ''} onChange={(event) => changeFilter('targetType', event.target.value)}>
          <option value="">Tất cả</option>
          {Object.entries(targets).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </Select>
        <TextInput type="search" label="Lọc lý do trong trang này" value={reason} onChange={(event) => setReason(event.target.value)} />
        {relatedUserId && <Button variant="outline" onClick={() => changeFilter('relatedUserId', '')}>Bỏ lọc theo tài khoản</Button>}
      </div>
      {queue.isPending && <AdminLoading />}
      {queue.isError && <AdminError error={queue.error} retry={() => void queue.refetch()} />}
      {queue.isSuccess && (
        <>
          {query && <p className="mb-3 text-body-md text-neutral-700" role="status">{rows.length} báo cáo khớp trên trang này. Chuyển trang để kiểm tra các báo cáo khác.</p>}
          <Table head={['Mã báo cáo', 'Đối tượng', 'Lý do', 'Thời điểm gửi', 'Trạng thái', 'Thao tác']} empty={!rows.length}>
            {rows.map((row) => (
              <tr key={row.id} className="cursor-pointer hover:bg-neutral-50" onClick={() => setOpenId(row.id)}>
                <TableCell><span title={row.id} className="font-mono">#{row.id.slice(0, 8)}</span></TableCell>
                <TableCell>
                  <span className="font-semibold">{targets[row.targetType]}</span>
                  <span title={row.targetId} className="ml-1 font-mono text-caption">#{row.targetId.slice(0, 8)}</span>
                  <span className="line-clamp-2 max-w-64 break-words text-caption text-neutral-700">{row.targetExcerpt ?? 'Đã xoá'}</span>
                </TableCell>
                <TableCell><span className="line-clamp-2 max-w-72 break-words">{row.reason}</span></TableCell>
                <TableCell>{formatDateTime(row.createdAt)}</TableCell>
                <TableCell><StatusBadge status={row.status} /></TableCell>
                <TableCell>
                  <Button variant="outline">
                    {row.status === 'PENDING' ? 'Xem / Nhận' : row.status === 'REVIEWING' ? 'Xử lý' : 'Xem'}
                  </Button>
                </TableCell>
              </tr>
            ))}
          </Table>
          <QueuePagination data={queue.data} />
        </>
      )}
      {openId && <ReportDrawer key={openId} id={openId} onClose={() => setOpenId(null)} />}
    </>
  )
}

function ReportDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const detail = useReportDetail(id)
  const report = detail.isSuccess ? detail.data : null
  const [removingVersion, setRemovingVersion] = useState<string | null>(null)
  const removing = report?.status === 'REVIEWING' && report.updatedAt === removingVersion
    && report.target.targetType !== 'ACCOUNT' && report.target.status === 'ACTIVE'
    ? report.target : null
  return (
    <Drawer open title={`Chi tiết báo cáo #${id.slice(0, 8)}`} width="md:w-[640px]" onClose={onClose}
      footer={report && <>
        <ReportActions report={report} onClose={onClose} onRemove={() => setRemovingVersion(report.updatedAt)} />
        {removing && (
          <RemovalModal contentType={removing.targetType} contentId={removing.id} onDone={onClose} onClose={() => setRemovingVersion(null)} />
        )}
      </>}>
      {detail.isPending && <AdminLoading />}
      {detail.isError && <AdminError error={detail.error} retry={() => void detail.refetch()} />}
      {report && (
        <div className="space-y-6 text-body-md break-words">
          <div className="space-y-2">
            <StatusBadge status={report.status} />
            <p className="text-caption text-neutral-700">Mã báo cáo: {report.id}</p>
            <p>Người báo cáo: <strong>@{report.reporter.username}</strong> (ẩn danh với bên bị báo cáo)</p>
            <p>Gửi lúc {formatDateTime(report.createdAt)} · Cập nhật {formatDateTime(report.updatedAt)}</p>
            <p className="whitespace-pre-wrap"><strong>Lý do: </strong>{report.reason}</p>
          </div>
          <section>
            <h3 className="text-h4 font-semibold">{targets[report.targetType]} bị báo cáo</h3>
            <p className="mb-2 text-caption text-neutral-700">Mã đối tượng: {report.targetId}</p>
            <TargetContext report={report} removing={!!removing} />
          </section>
          <section>
            <h3 className="mb-2 text-h4 font-semibold">Lịch sử xử lý</h3>
            <ol className="space-y-2">
              {report.history.map((entry, index) => (
                <li key={index} className="flex flex-wrap items-center gap-2 text-caption text-neutral-700">
                  <StatusBadge status={entry.status} />
                  <span>{formatDateTime(entry.changedAt)}</span>
                  <span>{entry.actorId === null ? 'Hệ thống' : entry.actorId === report.reporter.id ? 'Người báo cáo' : 'Quản trị viên #' + entry.actorId.slice(0, 8)}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </Drawer>
  )
}

function TargetContext({ report, removing }: { report: ReportDetail; removing: boolean }) {
  const target = report.target
  if (target.status === 'DELETED') {
    return <InfoBox tone="warning">{target.targetType === 'ACCOUNT' ? 'Tài khoản đã bị xoá.' : 'Nội dung đã bị xoá.'}</InfoBox>
  }
  if (target.targetType === 'ACCOUNT') {
    const { account } = target
    return (
      <div className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50 p-4">
        <p><strong>{account.displayName}</strong> (@{account.username})</p>
        <StatusBadge status={account.status} />
        <p>{account.email}</p>
        <p>Ngày tạo: {formatDateTime(account.createdAt)}</p>
        {account.suspensionReason && <p>Lý do tạm khoá: {account.suspensionReason}</p>}
      </div>
    )
  }
  const rootType = target.rootType ?? target.targetType
  const rootId = target.rootId ?? target.id
  return (
    <div className="space-y-3 rounded-md border border-neutral-200 bg-neutral-50 p-4">
      <p>Tác giả: <strong>{target.author.displayName}</strong> (@{target.author.username})</p>
      {target.title && <h4 className="text-body-lg font-semibold">{target.title}</h4>}
      <p className="whitespace-pre-wrap">{target.body}</p>
      {!removing && <ReportedImages id={report.id} />}
      <Link to={`/${rootType === 'ARTICLE' ? 'articles' : 'questions'}/${rootId}`} className="inline-flex items-center gap-2 font-semibold text-primary-700 underline">
        <ExternalLink className="size-4" aria-hidden />{target.targetType === 'COMMENT' ? 'Xem thảo luận' : 'Mở trang chi tiết'} (chỉ đọc)
      </Link>
    </div>
  )
}

function ReportedImages({ id }: { id: string }) {
  const images = useReportedImages(id)
  if (images.isError) return <AdminError error={images.error} retry={() => void images.refetch()} />
  if (images.isPending) return <p role="status">Đang tải ảnh…</p>
  return <ImageGrid images={images.data.images} label="Ảnh trong nội dung" />
}

function ReportActions({ report, onClose, onRemove }: { report: ReportDetail; onClose: () => void; onRemove: () => void }) {
  const transition = useReportTransition()
  const busy = transition.isPending

  function act(action: ReportAction) {
    transition.mutate({ id: report.id, action }, {
      onSuccess: (result) => {
        toast.success(resultMessages[action])
        if (result.status !== 'REVIEWING') onClose()
      },
    })
  }

  return (
    <div className="space-y-3">
      {transition.error && <ErrorBanner message={transition.error.message} />}
      {report.status === 'PENDING' && <Button full loading={busy} onClick={() => act('review')}>Tiếp nhận xử lý</Button>}
      {report.status === 'REJECTED' && <Button full loading={busy} onClick={() => act('reopen')}>Mở lại báo cáo</Button>}
      {report.status === 'RESOLVED' && <p className="text-body-md text-neutral-700">Báo cáo đã giải quyết, không thể mở lại.</p>}
      {report.status === 'REVIEWING' && (
        <>
          <ModerationActions report={report} busy={busy} onRemove={onRemove} />
          <div className="flex gap-3 border-t border-neutral-200 pt-3">
            <Button className="flex-1" loading={busy && transition.variables?.action === 'resolve'} disabled={busy} icon={<Check className="size-4" />} onClick={() => act('resolve')}>Hoàn tất</Button>
            <Button variant="outline" className="flex-1" loading={busy && transition.variables?.action === 'reject'} disabled={busy} onClick={() => act('reject')}>Bác bỏ</Button>
          </div>
        </>
      )}
    </div>
  )
}

function ModerationActions({ report, busy, onRemove }: { report: ReportDetail; busy: boolean; onRemove: () => void }) {
  const [suspending, setSuspending] = useState(false)
  const selfId = useAuthStore((state) => state.currentUser?.id)
  const target = report.target
  const author = useAdminAccount(target.author?.id)
  const account = target.account ?? (author.isSuccess ? author.data : undefined)
  const canSuspend = account && account.status === 'ACTIVE' && account.role !== 'ADMIN' && account.id !== selfId

  return (
    <div className="flex flex-wrap items-center gap-3">
      {target.author && author.isError && (author.error instanceof HttpApiError && author.error.status === 404
        ? <p className="text-body-md text-neutral-700">Tài khoản tác giả không còn tồn tại.</p>
        : <AdminError error={author.error} retry={() => void author.refetch()} />)}
      {target.targetType !== 'ACCOUNT' && (
        <Button variant="danger" disabled={busy || target.status === 'DELETED'} icon={<Trash2 className="size-4" />} onClick={onRemove}>Gỡ nội dung</Button>
      )}
      {canSuspend && (
        <Button variant="outline" disabled={busy} icon={<ShieldAlert className="size-4" />} onClick={() => setSuspending(true)}>Tạm khoá tài khoản</Button>
      )}
      {target.author && author.isPending && <span role="status" className="text-caption">Đang kiểm tra tài khoản…</span>}
      {target.author && account && <StatusBadge status={account.status} />}
      {suspending && account && <SuspendModal account={account} defaultReason={report.reason} onClose={() => setSuspending(false)} />}
    </div>
  )
}
