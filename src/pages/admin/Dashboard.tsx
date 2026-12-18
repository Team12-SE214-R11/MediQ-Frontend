import { ArrowRight, BookOpen, Flag, MessageCircleQuestion, RefreshCw, Users } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import type { Dashboard } from '../../api/admin'
import { Button, Card, Select } from '../../components/ui'
import { useDashboard } from '../../hooks/use-admin'
import { formatDateTime } from '../../lib/utils'
import { AdminError, AdminLoading, PageTitle } from './Shared'

const number = new Intl.NumberFormat('vi-VN')

function AccountChart({ accounts }: { accounts: Dashboard['accounts'] }) {
  const [group, setGroup] = useState('all')
  const { active, suspended } = accounts
  const rows = [
    { label: 'Người dùng thường', active: active.normalUsers, suspended: suspended.normalUsers },
    { label: 'Bác sĩ đã xác minh', active: active.verifiedDoctors, suspended: suspended.verifiedDoctors },
  ].map((row) => ({ ...row, value: group === 'active' ? row.active : group === 'suspended' ? row.suspended : row.active + row.suspended }))
  const total = rows.reduce((sum, row) => sum + row.value, 0)
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h4 font-semibold">Cơ cấu tài khoản</h2>
        <Select label="Trạng thái" value={group} onChange={(event) => setGroup(event.target.value)}>
          <option value="all">Tất cả</option>
          <option value="active">Đang hoạt động</option>
          <option value="suspended">Tạm khoá</option>
        </Select>
      </div>
      <div className="my-6 space-y-5" aria-live="polite">
        {total === 0 ? <p>Không có tài khoản ở trạng thái này.</p> : rows.map(({ label, value }) => (
          <div key={label}>
            <div className="mb-2 flex justify-between gap-2 text-body-md">
              <span>{label}</span><strong>{number.format(value)} / {number.format(total)}</strong>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-neutral-100" aria-hidden>
              <div className="h-full rounded-full bg-teal-700" style={{ width: (100 * value / total) + '%' }} />
            </div>
          </div>
        ))}
      </div>
      <Link className="font-semibold text-primary-700 underline" to="/admin/accounts">Quản lý tài khoản</Link>
    </Card>
  )
}

function Overview({ data }: { data: Dashboard }) {
  const metrics = [
    { title: 'Tổng người dùng', value: data.accounts.active.total + data.accounts.suspended.total, icon: Users },
    { title: 'Câu hỏi đang hiển thị', value: data.activeQuestions, icon: MessageCircleQuestion },
    { title: 'Bài viết bác sĩ', value: data.activeArticles, icon: BookOpen },
    { title: 'Báo cáo chờ duyệt', value: data.reports.pending, icon: Flag },
  ]
  const queues = [
    { label: 'Hồ sơ bác sĩ chờ duyệt', to: '/admin/verifications', count: data.pendingVerifications },
    { label: 'Báo cáo chờ xử lý', to: '/admin/reports?status=PENDING', count: data.reports.pending },
    { label: 'Báo cáo đang xem xét', to: '/admin/reports?status=REVIEWING', count: data.reports.reviewing },
  ]
  return (
    <>
      <p className="mb-4 text-body-md text-neutral-700">Cập nhật lúc {formatDateTime(data.generatedAt)} (GMT+7)</p>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-6">
        {metrics.map(({ title, value, icon: Icon }) => (
          <Card key={title} className="flex flex-col justify-between gap-3">
            <dt className="flex flex-wrap items-center gap-2 text-body-md text-neutral-700"><Icon className="size-5 text-primary-700" aria-hidden />{title}</dt>
            <dd className="text-h2 font-bold text-primary-900 tabular-nums">{number.format(value)}</dd>
          </Card>
        ))}
      </dl>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <AccountChart accounts={data.accounts} />
        <Card>
          <h2 className="mb-3 text-h4 font-semibold">Hàng đợi kiểm duyệt</h2>
          {queues.map(({ label, to, count }) => (
            <Link key={to} to={to} className="flex min-h-12 items-center gap-3 border-b border-neutral-200 py-3 text-body-md text-primary-700 hover:underline">
              <span className="flex-1">{label}</span><strong>{number.format(count)}</strong><ArrowRight className="size-4" aria-hidden />
            </Link>
          ))}
          <Link className="mt-5 inline-block font-semibold text-primary-700 underline" to="/admin/tags">Quản lý thẻ chuyên khoa</Link>
        </Card>
      </div>
    </>
  )
}

export function AdminDashboardPage() {
  const dashboard = useDashboard()
  return (
    <>
      <PageTitle action={<Button variant="outline" icon={<RefreshCw className="size-4" />} loading={dashboard.isFetching} onClick={() => dashboard.refetch()}>Làm mới</Button>}>
        Tổng quan hệ thống
      </PageTitle>
      {dashboard.isPending ? <AdminLoading /> : dashboard.isError ? <AdminError error={dashboard.error} retry={dashboard.refetch} /> : <Overview data={dashboard.data} />}
    </>
  )
}
