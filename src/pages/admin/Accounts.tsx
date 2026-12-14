import { AlertTriangle, Search } from 'lucide-react'
import { useState } from 'react'
import type { AdminAccount } from '../../api/admin-accounts'
import { HttpApiError } from '../../api/client'
import { StatusBadge } from '../../components/domain'
import { Button, Drawer, EmptyState, ErrorBanner, InfoBox, Modal, Select, TextInput, Textarea, toast } from '../../components/ui'
import {
  useAccountFilter, useAdminAccount, useAdminAccounts, useSuspendAccount, useUnsuspendAccount, validateSuspension,
} from '../../hooks/use-admin-accounts'
import { LIMITS, formatDateTime } from '../../lib/utils'
import { useAuthStore } from '../../store/auth'
import { AdminError, AdminLoading, AdminPagination, PageTitle, Table, TableCell } from './Shared'

type AccountModalProps = { account: AdminAccount; onClose: () => void }
const durations = [
  ['1', '1 ngày'], ['3', '3 ngày'], ['7', '7 ngày'], ['30', '30 ngày'],
  ['180', '180 ngày'], ['365', '365 ngày'], ['custom', 'Tuỳ chỉnh'], ['indefinite', 'Vô thời hạn'],
]

export function SuspendModal({ account, defaultReason = '', onClose }: AccountModalProps & { defaultReason?: string }) {
  const currentId = useAuthStore((state) => state.currentUser?.id)
  const [choice, setChoice] = useState('7')
  const [custom, setCustom] = useState('')
  const [reason, setReason] = useState(defaultReason)
  const [submitted, setSubmitted] = useState(false)
  const suspend = useSuspendAccount()
  const validation = validateSuspension(choice === 'indefinite' ? null : choice === 'custom' ? custom : choice, reason)
  const error = suspend.error instanceof HttpApiError ? suspend.error : null
  const blocked = account.role === 'ADMIN' || account.id === currentId || account.status !== 'ACTIVE'
  const close = () => { if (!suspend.isPending) onClose() }
  const submit = () => {
    setSubmitted(true)
    if (!validation.data || blocked || suspend.isPending) return
    suspend.mutate({ id: account.id, data: validation.data }, {
      onSuccess: () => {
        toast.success(`Đã tạm khoá @${account.username}`)
        onClose()
      },
    })
  }
  return (
    <Modal open onClose={close} title={`Tạm khoá tài khoản @${account.username}`} tone="danger"
      footer={<>
        <Button variant="outline" disabled={suspend.isPending} onClick={close}>Huỷ</Button>
        <Button variant="danger" loading={suspend.isPending} disabled={blocked} onClick={submit}>Xác nhận tạm khoá</Button>
      </>}>
      {blocked ? <ErrorBanner message="Không thể tạm khoá tài khoản này." /> : <>
        <InfoBox tone="warning" icon={<AlertTriangle />}>Người dùng sẽ bị đăng xuất khỏi tất cả thiết bị và không thể đăng nhập trong thời gian tạm khoá.</InfoBox>
        <fieldset className="mt-4" disabled={suspend.isPending}>
          <legend className="mb-2 text-body-md font-medium">Thời hạn tạm khoá <span className="text-danger-600">*</span></legend>
          <div className="grid grid-cols-2 gap-x-4 md:grid-cols-4">
            {durations.map(([value, label]) => (
              <label key={value} className="flex h-11 cursor-pointer items-center gap-2 text-body-md">
                <input type="radio" name="suspend-days" checked={choice === value} onChange={() => { setChoice(value); suspend.reset() }} className="size-[18px] accent-primary-700" />{label}
              </label>
            ))}
          </div>
          {choice === 'custom' && <div className="mt-2 max-w-56">
            <TextInput label="Số ngày (1–365)" required inputMode="numeric" value={custom} onChange={(e) => { setCustom(e.target.value); suspend.reset() }}
              error={(submitted && validation.daysError) || error?.fieldError('days')} />
          </div>}
        </fieldset>
        <div className="my-4">
          <Textarea label="Lý do tạm khoá (ghi vào nhật ký kiểm toán)" required value={reason} disabled={suspend.isPending}
            onChange={(e) => { setReason(e.target.value); suspend.reset() }} max={LIMITS.reason} maxLength={LIMITS.reason}
            error={(submitted && validation.reasonError) || error?.fieldError('reason')} />
        </div>
        {suspend.error && <ErrorBanner message={suspend.error.message} />}
      </>}
    </Modal>
  )
}

function UnsuspendModal({ account, onClose }: AccountModalProps) {
  const unsuspend = useUnsuspendAccount()
  const close = () => { if (!unsuspend.isPending) onClose() }
  const submit = () => unsuspend.mutate(account.id, {
    onSuccess: () => {
      toast.success(`Đã mở khoá @${account.username}`)
      onClose()
    },
  })
  return (
    <Modal open onClose={close} title={`Mở khoá tài khoản @${account.username}`} size="sm"
      footer={<>
        <Button variant="outline" disabled={unsuspend.isPending} onClick={close}>Huỷ</Button>
        <Button loading={unsuspend.isPending} onClick={submit}>Xác nhận mở khoá</Button>
      </>}>
      <p className="text-body-md">Người dùng có thể đăng nhập lại ngay sau khi mở khoá.</p>
      {unsuspend.error && <ErrorBanner message={unsuspend.error.message} />}
    </Modal>
  )
}

type Action = { kind: 'detail' | 'suspend' | 'unsuspend'; account: AdminAccount }
type ActionProps = { account: AdminAccount; onAction: (action: Action) => void }

function AccountAction({ account, onAction }: ActionProps) {
  const currentId = useAuthStore((state) => state.currentUser?.id)
  if (account.role === 'ADMIN' || account.id === currentId) return null
  return account.status === 'ACTIVE'
    ? <Button variant="outline" className="border-danger-700 text-danger-700" onClick={() => onAction({ kind: 'suspend', account })}>Tạm khoá</Button>
    : <Button variant="outline" onClick={() => onAction({ kind: 'unsuspend', account })}>Mở khoá</Button>
}

function AccountDrawer({ account, onAction, onClose }: ActionProps & AccountModalProps) {
  const detail = useAdminAccount(account.id)
  const data = detail.data
  return (
    <Drawer open onClose={onClose} title={`Tài khoản @${account.username}`} width="md:w-[480px]">
      {detail.isPending ? <AdminLoading /> : detail.error ? <AdminError error={detail.error} retry={detail.refetch} /> : data && <>
        <dl className="space-y-3 text-body-md">
          <div><dt className="text-neutral-700">Tên hiển thị</dt><dd className="font-semibold break-words">{data.displayName}</dd></div>
          <div><dt className="text-neutral-700">Email</dt><dd className="break-all">{data.email}</dd></div>
          <div><dt className="text-neutral-700">Vai trò</dt><dd>{data.role}</dd></div>
          <div><dt className="text-neutral-700">Ngày tạo</dt><dd>{formatDateTime(data.createdAt)}</dd></div>
          <div><dt className="text-neutral-700">Trạng thái</dt><dd><StatusBadge status={data.status} /></dd></div>
          {data.status === 'SUSPENDED' && <>
            <div><dt className="text-neutral-700">Lý do tạm khoá</dt><dd className="whitespace-pre-wrap break-words">{data.suspensionReason || 'Không ghi lý do'}</dd></div>
            <div><dt className="text-neutral-700">Thời hạn</dt><dd>{data.suspendedUntil ? `Đến ${formatDateTime(data.suspendedUntil)}` : 'Vô thời hạn'}</dd></div>
          </>}
        </dl>
        <div className="mt-6"><AccountAction account={data} onAction={onAction} /></div>
      </>}
    </Drawer>
  )
}

export function AccountsPage() {
  const [page, setPage] = useState(1)
  const [term, setTerm] = useState('')
  const [byEmail, setByEmail] = useState(false)
  const [emailTerm, setEmailTerm] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [action, setAction] = useState<Action | null>(null)
  const accounts = useAdminAccounts(page)
  const { rows, emails } = useAccountFilter(accounts.data?.items ?? [], byEmail ? emailTerm : term, role, status, byEmail)
  const lastPage = Math.max(1, accounts.data?.totalPages ?? page)
  if (page > lastPage) setPage(lastPage)
  const close = () => setAction(null)
  return (
    <>
      <PageTitle>Quản lý & kiểm soát tài khoản người dùng</PageTitle>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (byEmail) setEmailTerm(term.trim()) }}>
          <Select label="Tìm theo" value={byEmail ? 'email' : 'name'} onChange={(e) => { setByEmail(e.target.value === 'email'); setTerm(''); setEmailTerm('') }}>
            <option value="name">Tên / Username</option><option value="email">Email</option>
          </Select>
          <div className="w-64">
            <TextInput aria-label="Tìm tài khoản" placeholder={byEmail ? 'Nhập email…' : 'Tìm tên / username…'} prefix={<Search className="size-4" />} value={term}
              onChange={(e) => { setTerm(e.target.value); setEmailTerm('') }} />
          </div>
          {byEmail && <Button type="submit" disabled={!term.trim()}>Tìm email</Button>}
        </form>
        <Select label="Vai trò" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Tất cả</option><option value="NORMAL_USER">NORMAL_USER</option><option value="VERIFIED_DOCTOR">VERIFIED_DOCTOR</option><option value="ADMIN">ADMIN</option>
        </Select>
        <Select label="Trạng thái" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Tất cả</option><option value="ACTIVE">ACTIVE</option><option value="SUSPENDED">SUSPENDED</option>
        </Select>
      </div>
      {accounts.isPending ? <AdminLoading /> : accounts.error ? <AdminError error={accounts.error} retry={accounts.refetch} /> : <>
        {accounts.data.totalPages > 1 && <p className="mb-3 text-body-md text-neutral-700">Tìm kiếm và bộ lọc áp dụng cho trang hiện tại. Chuyển trang để xem thêm kết quả.</p>}
        {emails?.isPending ? <AdminLoading /> : emails?.error ? <AdminError error={emails.error} retry={emails.refetch} /> : !rows.length ? (
          <EmptyState icon={<Search />} title="Không tìm thấy tài khoản phù hợp" />
        ) : (
          <Table head={['Username', 'Vai trò', 'Trạng thái', 'Hành động']}>
            {rows.map((account) => (
              <tr key={account.id} className="hover:bg-neutral-50">
                <TableCell>
                  <button type="button" onClick={() => setAction({ kind: 'detail', account })} className="font-semibold text-primary-700 underline">@{account.username}</button>
                  <span className="block text-caption text-neutral-700">{account.displayName}</span>
                  {emails && <span className="block text-caption text-neutral-700">{emails.data?.[account.id]}</span>}
                </TableCell>
                <TableCell><span className="font-mono text-caption">{account.role}</span></TableCell>
                <TableCell>
                  <StatusBadge status={account.status} />
                  {account.status === 'SUSPENDED' && (
                    <button type="button" onClick={() => setAction({ kind: 'detail', account })} className="block py-1 text-caption text-primary-700 underline">Xem thời hạn</button>
                  )}
                </TableCell>
                <TableCell><AccountAction account={account} onAction={setAction} /></TableCell>
              </tr>
            ))}
          </Table>
        )}
        <AdminPagination data={accounts.data} onChange={setPage} />
      </>}
      {action?.kind === 'detail' && <AccountDrawer account={action.account} onAction={setAction} onClose={close} />}
      {action?.kind === 'suspend' && <SuspendModal account={action.account} onClose={close} />}
      {action?.kind === 'unsuspend' && <UnsuspendModal account={action.account} onClose={close} />}
    </>
  )
}
