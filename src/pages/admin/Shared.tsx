import type { ReactNode } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { ErrorBanner, Pagination, SkeletonList } from '../../components/ui'

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="text-h2 text-neutral-950">{children}</h1>{action}</div>
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto border border-neutral-200 bg-white">
      <table className="w-full text-left text-body-md">
        <thead className="bg-neutral-100 text-body-md font-semibold text-neutral-900">
          <tr>{head.map((h) => <th key={h} scope="col" className="h-12 whitespace-nowrap px-4 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-neutral-200">
          {empty ? <tr><td colSpan={head.length} className="p-8 text-center text-neutral-700">Không có bản ghi nào.</td></tr> : children}
        </tbody>
      </table>
    </div>
  )
}

export function TableCell({ children }: { children: ReactNode }) {
  return <td className="px-4 py-3 align-middle">{children}</td>
}

export function AdminLoading() {
  return <div role="status"><span className="sr-only">Đang tải dữ liệu…</span><SkeletonList /></div>
}

export function AdminError({ error, retry }: { error: Error; retry: () => void }) {
  return <ErrorBanner message={error.message || 'Không tải được dữ liệu.'} onRetry={retry} />
}

interface PageInfo {
  page: number
  totalItems: number
  totalPages: number
}

export function AdminPagination({ data, onChange }: { data: PageInfo; onChange: (page: number) => void }) {
  return <Pagination page={data.page} pageCount={Math.max(1, data.totalPages)} onChange={onChange} summary={'Tổng cộng ' + data.totalItems + ' bản ghi'} />
}

export function QueuePagination({ data }: { data: PageInfo }) {
  const [params, setParams] = useSearchParams()
  function withPage(page: number) {
    const next = new URLSearchParams(params)
    if (page > 1) next.set('page', String(page))
    else next.delete('page')
    return next
  }
  // A moderation decision can remove the last item on the last page.
  const lastPage = Math.max(1, data.totalPages)
  if (data.page > lastPage) return <Navigate replace to={{ search: withPage(lastPage).toString() }} />
  return <AdminPagination data={data} onChange={(page) => setParams(withPage(page))} />
}
