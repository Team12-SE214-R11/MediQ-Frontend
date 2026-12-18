import { useMemo, useState } from 'react'
import { Eye, RefreshCw } from 'lucide-react'
import type { AuditEntry } from '../../api/admin'
import { Button, Card, Drawer, Select, TextInput } from '../../components/ui'
import { useAuditLogs } from '../../hooks/use-admin'
import { actorName, filterAuditLogs, hasReversedAuditRange, type AuditFilters } from '../../lib/admin-audit'
import { formatDateTime } from '../../lib/utils'
import { AdminError, AdminLoading, PageTitle, Table as AdminTable, TableCell } from './Shared'

const initial: AuditFilters = { actor: '', action: '', target: '', from: '', to: '' }

function AuditDetail({ entry, onClose }: { entry: AuditEntry; onClose: () => void }) {
  return (
    <Drawer open title="Chi tiết nhật ký kiểm toán" onClose={onClose} width="md:w-[640px]">
      <dl className="space-y-4 break-words text-body-md">
        <div><dt className="text-neutral-600">Thời gian (GMT+7)</dt><dd className="font-semibold">{formatDateTime(entry.createdAt)}</dd></div>
        <div><dt className="text-neutral-600">Người thực hiện</dt><dd className="font-semibold">{actorName(entry)}{entry.actorId && <span className="ml-2 text-caption text-neutral-700">#{entry.actorId}</span>}</dd></div>
        <div><dt className="text-neutral-600">Hành động</dt><dd className="font-mono">{entry.action}</dd></div>
        <div><dt className="text-neutral-600">Đối tượng</dt><dd className="font-mono">{entry.targetType} #{entry.targetId}</dd></div>
        <div><dt className="text-neutral-600">Metadata</dt><dd><pre className="overflow-auto whitespace-pre-wrap rounded bg-neutral-100 p-3 text-caption">{JSON.stringify(entry.metadata, null, 2)}</pre></dd></div>
      </dl>
    </Drawer>
  )
}

export function AuditLogPage() {
  const logs = useAuditLogs()
  const [filters, setFilters] = useState(initial)
  const [selected, setSelected] = useState<AuditEntry | null>(null)
  const loaded = useMemo(() => logs.data?.pages.flatMap((page) => page.items) ?? [], [logs.data])
  const entries = useMemo(() => filterAuditLogs(loaded, filters), [loaded, filters])
  const total = logs.data?.pages[0]?.totalItems ?? 0
  const actions = [...new Set(loaded.map((entry) => entry.action))].sort()
  const targets = [...new Set(loaded.map((entry) => entry.targetType))].sort()
  const update = (key: keyof AuditFilters, value: string) => setFilters((old) => ({ ...old, [key]: value }))
  const hasFilters = Object.values(filters).some(Boolean)
  const reversedRange = hasReversedAuditRange(filters)

  return (
    <>
      <PageTitle action={<Button variant="outline" icon={<RefreshCw className="size-4" />} loading={logs.isFetching} onClick={() => void logs.refetch()}>Làm mới</Button>}>
        Nhật ký kiểm toán hệ thống
      </PageTitle>
      <Card className="mb-6 grid items-end gap-4 md:grid-cols-3">
        <TextInput label="Người thực hiện" placeholder="Tên hoặc ID tài khoản" value={filters.actor} onChange={(event) => update('actor', event.target.value)} />
        <Select stacked label="Hành động" value={filters.action} onChange={(event) => update('action', event.target.value)}>
          <option value="">Tất cả</option>
          {filters.action && !actions.includes(filters.action) && <option value={filters.action}>{filters.action}</option>}
          {actions.map((action) => <option key={action} value={action}>{action}</option>)}
        </Select>
        <Select stacked label="Loại đối tượng" value={filters.target} onChange={(event) => update('target', event.target.value)}>
          <option value="">Tất cả</option>
          {filters.target && !targets.includes(filters.target) && <option value={filters.target}>{filters.target}</option>}
          {targets.map((target) => <option key={target} value={target}>{target}</option>)}
        </Select>
        <TextInput label="Từ ngày" type="date" value={filters.from} onChange={(event) => update('from', event.target.value)} />
        <TextInput label="Đến ngày" type="date" value={filters.to} onChange={(event) => update('to', event.target.value)} />
        <Button variant="outline" className="h-12 md:h-11" disabled={!hasFilters} onClick={() => setFilters(initial)}>Xoá bộ lọc</Button>
      </Card>
      {reversedRange && <p className="mb-4 text-body-md text-danger-700" role="alert">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p>}
      {logs.isPending ? <AdminLoading /> : logs.isError && !logs.data ? <AdminError error={logs.error} retry={() => void logs.refetch()} /> : (
        <>
          <p className="mb-3 text-body-md text-neutral-700" role="status">
            Đang hiển thị {entries.length} bản ghi phù hợp trên {loaded.length} bản ghi đã tải. Tổng cộng {total} bản ghi; tiếp tục tải thêm để mở rộng phạm vi lọc.
          </p>
          <AdminTable head={['Thời gian', 'Người thực hiện', 'Hành động', 'Đối tượng', 'Thao tác']} empty={!entries.length}>
            {entries.map((entry) => (
              <tr key={entry.id} className="hover:bg-neutral-50">
                <TableCell>{formatDateTime(entry.createdAt)}</TableCell>
                <TableCell>{actorName(entry)}</TableCell>
                <TableCell><span className="font-mono text-caption">{entry.action}</span></TableCell>
                <TableCell><span className="font-mono text-caption">{entry.targetType} #{entry.targetId.slice(0, 8)}</span></TableCell>
                <TableCell><Button variant="ghost" icon={<Eye className="size-4" />} onClick={() => setSelected(entry)}>Xem</Button></TableCell>
              </tr>
            ))}
          </AdminTable>
          {logs.isError ? (
            <div className="mt-4"><AdminError error={logs.error} retry={() => void (logs.isFetchNextPageError ? logs.fetchNextPage() : logs.refetch())} /></div>
          ) : logs.hasNextPage && (
            <Button className="mt-4" variant="outline" loading={logs.isFetchingNextPage} disabled={logs.isFetching} onClick={() => void logs.fetchNextPage()}>Tải thêm nhật ký</Button>
          )}
        </>
      )}
      {selected && <AuditDetail entry={selected} onClose={() => setSelected(null)} />}
    </>
  )
}
