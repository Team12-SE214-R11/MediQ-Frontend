import { AlertTriangle, Check, ClipboardCheck, Clock, ShieldCheck, X } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { ImageGrid, StatusBadge } from '../../components/domain'
import { Breadcrumb, Button, Card, InfoBox } from '../../components/ui'
import { cn, formatDate, formatDateTime } from '../../lib/utils'
import { latestVerification, useCurrentUser, useDb } from '../../mock/store'

// ---------- WF-DV-02 ----------
function Step({ state, label, sub }: { state: 'done' | 'wait' | 'fail' | 'todo'; label: string; sub?: string }) {
  const style = { done: 'bg-success-600 text-white', wait: 'bg-warning-600 text-white', fail: 'bg-danger-600 text-white', todo: 'bg-neutral-200 text-neutral-700' }[state]
  const Icon = { done: Check, wait: Clock, fail: X, todo: ClipboardCheck }[state]
  return (
    <li className="flex flex-1 items-center gap-3 md:flex-col md:text-center">
      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', style)}><Icon className="size-5" aria-hidden /></span>
      <span><span className="block text-body-md font-semibold text-neutral-900">{label}</span>{sub && <span className="block text-caption text-neutral-700">{sub}</span>}</span>
    </li>
  )
}

export function VerificationStatusView() {
  const db = useDb()
  const me = useCurrentUser()!
  const navigate = useNavigate()
  const all = db.verifications.filter((v) => v.accountId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const v = latestVerification(db, me.id)
  if (!v) {
    return (
      <div className="mx-auto max-w-[845px]">
        <Breadcrumb items={['Trang chủ', 'Xác minh Bác sĩ']} />
        <Card className="text-center">
          <ShieldCheck className="mx-auto size-16 text-badge-cyan" aria-hidden />
          <h1 className="mt-4 text-h2 text-primary-900">Trở thành Bác sĩ xác minh trên MediQ</h1>
          <p className="mx-auto mt-2 max-w-lg text-body-md text-neutral-700">Xác minh chứng chỉ hành nghề để nhận huy hiệu Bác sĩ xác minh, câu trả lời của bạn được làm nổi bật và bạn có thể đăng bài viết chuyên môn.</p>
          <div className="mt-6"><Button size="lg" variant="secondary" onClick={() => navigate('/doctor-verification/apply')}>Nộp hồ sơ xác minh</Button></div>
        </Card>
      </div>
    )
  }
  const decided = v.status !== 'PENDING'
  const rows: Array<[string, string]> = [['Số CCHN', v.license], ['Chuyên khoa', v.specialty], ['Chức danh', v.title], ['Nơi công tác', v.workplace], ['Năm hành nghề', String(v.startYear)], ['Minh chứng', `${v.files.length} tệp đã tải lên`]]
  return (
    <div className="mx-auto max-w-[1063px] space-y-6">
      <Breadcrumb items={['Trang chủ', 'Xác minh Bác sĩ', 'Trạng thái hồ sơ']} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-h3 text-primary-900 md:text-h2">Hồ sơ thẩm định hiện tại <span className="font-mono text-neutral-700">#{v.id}</span></h1>
          <div className="flex gap-2"><StatusBadge status={v.type} /><StatusBadge status={v.status} /></div>
        </div>
        <ol className="mt-6 flex flex-col gap-4 md:flex-row md:items-start">
          <Step state="done" label="Đã nộp hồ sơ" sub={formatDate(v.createdAt)} />
          <Step state={decided ? 'done' : 'wait'} label="Admin thẩm định" sub={decided ? 'Đã có kết quả' : 'Đang chờ duyệt'} />
          <Step state={v.status === 'APPROVED' ? 'done' : v.status === 'PENDING' ? 'todo' : 'fail'} label={v.status === 'APPROVED' ? 'Đã phê duyệt' : v.status === 'REJECTED' ? 'Bị từ chối' : v.status === 'REVOKED' ? 'Đã thu hồi' : 'Kết quả'} sub={v.decidedAt ? formatDate(v.decidedAt) : undefined} />
        </ol>
        {v.reason && (
          <div className="mt-6">
            <InfoBox tone="danger" icon={<AlertTriangle />}>
              <p className="font-semibold">{v.status === 'REVOKED' ? 'Lý do thu hồi từ Ban Quản trị:' : 'Lý do từ chối từ Ban Quản trị:'}</p>
              <p className="mt-1">{v.reason}</p>
            </InfoBox>
          </div>
        )}
        {v.status === 'APPROVED' && <div className="mt-6"><InfoBox icon={<ShieldCheck />}>Tài khoản của bạn đã có huy hiệu Bác sĩ xác minh. <Link to={`/doctor/${me.username}`} className="font-semibold text-primary-500 underline">Xem hồ sơ bác sĩ</Link></InfoBox></div>}
        <h2 className="mt-6 text-h4 font-semibold">Thông tin đã khai báo</h2>
        <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2">
          {rows.map(([k, val]) => <div key={k}><dt className="text-body-md text-neutral-500">{k}</dt><dd className="text-body-md font-semibold break-words">{val}</dd></div>)}
        </dl>
        <div className="mt-4"><ImageGrid images={v.files} label="Tệp minh chứng đã nộp" /></div>
        <div className="mt-6 flex flex-col gap-3 md:flex-row">
          {(v.status === 'REJECTED' || v.status === 'REVOKED') && <Button size="lg" className="md:h-10" onClick={() => navigate('/doctor-verification/apply')}>Nộp lại hồ sơ</Button>}
          {v.status === 'APPROVED' && <Button variant="outline" onClick={() => navigate('/doctor-verification/apply')}>Nộp hồ sơ cập nhật</Button>}
        </div>
      </Card>

      <Card>
        <h2 className="text-h4 font-semibold">Lịch sử thẩm định</h2>
        {/* Desktop: bảng. Mobile: danh sách cặp nhãn / giá trị. */}
        <ul className="mt-3 divide-y divide-neutral-200">
          {all.flatMap((x) => [...x.history].reverse().map((h, i) => (
            <li key={`${x.id}-${i}`} className="grid grid-cols-1 gap-1 py-3 text-body-md md:grid-cols-[160px_110px_120px_130px_1fr] md:items-center md:gap-4">
              <span className="tabular-nums text-neutral-700">{formatDateTime(h.at)}</span>
              <span className="font-mono">{x.id}</span>
              <span className="font-semibold">{h.action}</span>
              <span><StatusBadge status={h.status} /></span>
              <span className="break-words text-neutral-700">{h.note || '—'}</span>
            </li>
          )))}
        </ul>
      </Card>
    </div>
  )
}
