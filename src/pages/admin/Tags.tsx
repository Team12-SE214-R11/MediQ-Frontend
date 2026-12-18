import { Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { HttpApiError, type TagListItem } from '../../api/client'
import { Button, Card, EmptyState, ErrorBanner, InfoBox, Modal, TextInput, toast } from '../../components/ui'
import { useCreateTag, useDeleteTag } from '../../hooks/use-admin-accounts'
import { useDebouncedValue } from '../../hooks/useSearch'
import { useTags } from '../../hooks/useTags'
import { LIMITS, formatDate } from '../../lib/utils'
import { AdminError, AdminLoading, AdminPagination, PageTitle, Table, TableCell } from './Shared'

function CreateTagForm({ onCreated }: { onCreated: (name: string) => void }) {
  const [name, setName] = useState('')
  const create = useCreateTag()
  const error = create.error instanceof HttpApiError ? create.error.fieldError('name') : undefined
  const submit = () => {
    if (!name.trim() || create.isPending) return
    create.mutate({ name: name.trim() }, {
      onSuccess: (tag) => {
        toast.success('Đã tạo thẻ chuyên khoa mới')
        setName('')
        onCreated(tag.name)
      },
    })
  }
  return (
    <Card>
      <h2 className="text-h4 font-semibold">Tạo mới thẻ chuyên khoa</h2>
      <form className="mt-4 flex flex-wrap items-start gap-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <div className="w-96 max-w-full">
          <TextInput aria-label="Tên thẻ mới" required placeholder="Ví dụ: Nội thận – Tiết niệu" value={name}
            onChange={(e) => { setName(e.target.value); create.reset() }} disabled={create.isPending}
            max={LIMITS.tagName} maxLength={LIMITS.tagName} error={error ?? create.error?.message} />
        </div>
        <Button type="submit" className="h-11" icon={<Plus className="size-4" />} loading={create.isPending} disabled={!name.trim()}>Thêm thẻ mới</Button>
      </form>
    </Card>
  )
}

function DeleteTagModal({ tag, onClose }: { tag: TagListItem; onClose: () => void }) {
  const remove = useDeleteTag()
  const close = () => { if (!remove.isPending) onClose() }
  const submit = () => remove.mutate(tag.id, {
    onSuccess: () => {
      toast.success('Đã xoá thẻ')
      onClose()
    },
  })
  return (
    <Modal open onClose={close} title={`Xác nhận xoá thẻ chuyên khoa #${tag.name}`} tone="danger" size="sm"
      footer={<>
        <Button variant="outline" disabled={remove.isPending} onClick={close}>Huỷ</Button>
        <Button variant="danger" loading={remove.isPending} onClick={submit}>Xác nhận xoá</Button>
      </>}>
      <ul className="list-disc space-y-1 pl-5 text-body-md text-neutral-700">
        <li>Không thể chọn thẻ khi tạo hoặc chỉnh sửa bài viết và câu hỏi.</li>
        <li>Thẻ sẽ ẩn khỏi tìm kiếm và bộ lọc.</li>
        <li>{tag.contentCount} bài viết và câu hỏi đang gắn thẻ này vẫn giữ nguyên thẻ.</li>
      </ul>
      {remove.error && <ErrorBanner message={remove.error.message} />}
    </Modal>
  )
}

export function AdminTagsPage() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [deleting, setDeleting] = useState<TagListItem | null>(null)
  const search = useDebouncedValue(q.trim())
  const tags = useTags({ q: search, page }, search === q.trim())
  const filter = (term: string) => { setQ(term); setPage(1) }
  // A deletion can remove the final page, including when another admin deletes the tag first.
  const lastPage = Math.max(1, tags.data?.totalPages ?? page)
  if (page > lastPage) setPage(lastPage)
  return (
    <>
      <PageTitle>Quản trị danh mục thẻ chuyên khoa y tế (Tags)</PageTitle>
      <CreateTagForm onCreated={filter} />
      <div className="my-4 w-72 max-w-full">
        <TextInput aria-label="Tìm tên thẻ" placeholder="Tìm tên thẻ…" prefix={<Search className="size-4" />} value={q} onChange={(e) => filter(e.target.value)} />
      </div>
      {tags.isPending || search !== q.trim() ? <AdminLoading /> : tags.error ? <AdminError error={tags.error} retry={tags.refetch} /> : <>
        {!tags.data.items.length ? <EmptyState icon={<Search />} title={search ? 'Không tìm thấy thẻ phù hợp' : 'Chưa có thẻ chuyên khoa nào'} /> :
        <Table head={['Tên thẻ (Tag)', 'Số bài gắn', 'Ngày tạo', 'Thao tác']}>
          {tags.data.items.map((tag) => (
            <tr key={tag.id} className="hover:bg-neutral-50">
              <TableCell><span className="inline-flex rounded-full bg-teal-100 px-3 py-1 font-semibold break-all text-teal-800">#{tag.name}</span></TableCell>
              <TableCell>{tag.contentCount}</TableCell>
              <TableCell>{formatDate(tag.createdAt)}</TableCell>
              <TableCell><Button variant="ghost" className="text-danger-700" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(tag)}>Xoá thẻ</Button></TableCell>
            </tr>
          ))}
        </Table>}
        <AdminPagination data={tags.data} onChange={setPage} />
      </>}
      <div className="mt-4"><InfoBox>Không thể đổi tên hoặc gộp thẻ. Nếu có thẻ trùng, hãy giữ thẻ chuẩn và xoá thẻ thừa. Các bài viết và câu hỏi cũ vẫn giữ nguyên thẻ đã xoá.</InfoBox></div>
      {deleting && <DeleteTagModal tag={deleting} onClose={() => setDeleting(null)} />}
    </>
  )
}
