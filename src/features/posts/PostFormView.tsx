import { ArrowLeft, Info, Lock } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import {
  Disclaimer,
  ImageGrid,
  ImageUploader,
  Markdown,
  TagChip,
  TagPicker,
} from '../../components/domain'
import { Button, Card, ErrorBanner, InfoBox, Modal, TextInput, toast, useAction } from '../../components/ui'
import { NotFoundPage } from '../../layouts'
import { LIMITS, formatDateTime } from '../../lib/utils'
import { api, call, useCurrentUser, useDb } from '../../mock/store'
import type { PostKind } from '../../types'
import { MarkdownEditor } from './MarkdownEditor'

const LABEL = {
  question: {
    list: '/',
    listLabel: 'Về Câu hỏi',
    create: 'Đặt câu hỏi y tế',
    edit: 'Chỉnh sửa câu hỏi',
    submit: 'Đăng câu hỏi',
    bodyLabel: 'Mô tả',
    path: 'questions',
  },
  article: {
    list: '/articles',
    listLabel: 'Về Bài viết',
    create: 'Soạn bài viết chuyên môn',
    edit: 'Chỉnh sửa bài viết chuyên môn',
    submit: 'Xuất bản bài viết',
    bodyLabel: 'Nội dung',
    path: 'articles',
  },
} as const

const draftKey = (kind: PostKind) => `mediq-draft-${kind}`

// ---------- WF-SOC-01 / 03 / 04 / 06 ----------
export function PostFormView({ kind, mode }: { kind: PostKind; mode: 'create' | 'edit' }) {
  const { id } = useParams()
  const db = useDb()
  const me = useCurrentUser()!
  const navigate = useNavigate()
  const L = LABEL[kind]
  const existing = mode === 'edit' ? db.posts.find((p) => p.id === id && p.status === 'ACTIVE') : undefined
  const saved = mode === 'create' ? localStorage.getItem(draftKey(kind)) : null
  const initial = existing ?? (saved ? (JSON.parse(saved) as { title: string; body: string; tagIds: string[] }) : null)

  const [title, setTitle] = useState(initial?.title ?? '')
  const [body, setBody] = useState(initial?.body ?? '')
  const [tagIds, setTagIds] = useState<string[]>(initial?.tagIds ?? [])
  const [images, setImages] = useState<string[]>(existing?.images ?? [])
  const [touched, setTouched] = useState(false)
  const [preview, setPreview] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [keepDraft, setKeepDraft] = useState(!!saved)
  const [draftAt, setDraftAt] = useState<string | null>(null)
  const { run, loading, error } = useAction()
  const maxBody = kind === 'question' ? LIMITS.questionBody : LIMITS.articleBody
  const maxImages = kind === 'question' ? LIMITS.questionImages : LIMITS.articleImages
  const dirty = title !== (existing?.title ?? '') || body !== (existing?.body ?? '') || images.length !== (existing?.images.length ?? 0)

  // Nháp chỉ lưu trên thiết bị khi người dùng chọn; không đồng bộ lên máy chủ (WF-SOC README mục III).
  useEffect(() => {
    if (mode !== 'create' || !keepDraft) return
    const t = setTimeout(() => {
      localStorage.setItem(draftKey(kind), JSON.stringify({ title, body, tagIds }))
      setDraftAt(new Date().toISOString())
    }, 600)
    return () => clearTimeout(t)
  }, [keepDraft, title, body, tagIds, kind, mode])

  if (mode === 'edit' && !existing) return <NotFoundPage />
  if (existing && existing.authorId !== me.id) return <Navigate to="/403" replace />

  const errs = {
    title: !title.trim() ? 'Tiêu đề không được để trống.' : title.length > LIMITS.title ? `Tiêu đề tối đa ${LIMITS.title} ký tự.` : null,
    body: !body.trim() ? 'Nội dung không được để trống.' : body.length > maxBody ? 'Nội dung vượt quá giới hạn.' : null,
    tags: tagIds.length === 0 ? 'Cần chọn ít nhất một thẻ chuyên khoa.' : null,
  }

  const toggleKeepDraft = (checked: boolean) => {
    setKeepDraft(checked)
    if (!checked) {
      localStorage.removeItem(draftKey(kind))
      setDraftAt(null)
    }
  }

  const leave = () => navigate(existing ? `/${L.path}/${existing.id}` : L.list)
  const cancel = () => (dirty ? setDiscardOpen(true) : leave())

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (Object.values(errs).some(Boolean)) {
      toast.error('Vui lòng kiểm tra các trường được đánh dấu.')
      return
    }
    const input = { title, body, tagIds, images }
    const result = await run(
      () => call(() => (existing ? (api.updatePost(existing.id, input), existing.id) : api.createPost(kind, input)), 600),
      { silent: true },
    )
    if (result) {
      localStorage.removeItem(draftKey(kind))
      toast.success(existing ? 'Đã lưu thay đổi và tạo phiên bản mới' : kind === 'question' ? 'Đã đăng câu hỏi' : 'Đã xuất bản bài viết')
      navigate(`/${L.path}/${result}`)
    }
  }

  const form = (
    <Card className="space-y-6">
      {error && <ErrorBanner message={error.message} />}
      <TextInput
        label="Tiêu đề"
        required
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        max={LIMITS.title}
        error={touched ? errs.title : null}
        placeholder={kind === 'question' ? 'Ví dụ: Bé 3 tuổi sốt 2 ngày rồi nổi ban, có nguy hiểm không?' : 'Tiêu đề bài viết'}
      />
      <MarkdownEditor
        label={L.bodyLabel}
        required
        value={body}
        onChange={setBody}
        max={maxBody}
        error={touched ? errs.body : null}
        minHeightClass={kind === 'article' ? 'min-h-[420px]' : 'min-h-48 md:min-h-60'}
        hint="Hỗ trợ Markdown (bảng, trích dẫn, công thức). Không chia sẻ họ tên đầy đủ, số điện thoại hay địa chỉ trong nội dung."
        placeholder={kind === 'question' ? 'Mô tả triệu chứng, thời gian xuất hiện, thuốc đã dùng…' : 'Soạn thảo bài viết y khoa bằng Markdown…'}
      />
      <TagPicker value={tagIds} onChange={setTagIds} error={touched ? errs.tags : null} />
      <ImageUploader images={images} onChange={setImages} max={maxImages} label={kind === 'question' ? 'Ảnh xét nghiệm, đơn thuốc' : 'Ảnh minh hoạ'} />
      {mode === 'create' && kind === 'article' && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body-md">
          <input type="checkbox" checked={keepDraft} onChange={(e) => toggleKeepDraft(e.target.checked)} className="size-[18px] shrink-0 accent-primary-700" />
          <span>
            Lưu nháp trên thiết bị này{' '}
            <span className="block text-caption text-neutral-700">
              {draftAt ? `Đã lưu nháp lúc ${formatDateTime(draftAt)}. Nháp không đồng bộ sang thiết bị khác.` : 'Nháp chỉ nằm trong trình duyệt này, không gửi lên máy chủ.'}
            </span>
          </span>
        </label>
      )}
      {mode === 'edit' && <InfoBox icon={<Info />}>Lần lưu này sẽ tạo một phiên bản mới trong lịch sử chỉnh sửa. Các phiên bản cũ được giữ nguyên.</InfoBox>}
      <Disclaimer />
    </Card>
  )

  return (
    <form onSubmit={submit} noValidate className={kind === 'article' ? 'mx-auto max-w-[1063px]' : undefined}>
      <button type="button" onClick={cancel} className="mb-4 hidden h-11 items-center gap-2 text-body-md font-semibold text-primary-500 md:inline-flex">
        <ArrowLeft className="size-4" />
        {existing ? 'Về nội dung' : L.listLabel}
      </button>
      <h1 className="mb-6 text-h2 text-primary-900">{mode === 'create' ? L.create : L.edit}</h1>
      {kind === 'question' && mode === 'create' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">{form}</div>
          <aside className="space-y-4 lg:col-span-3 lg:col-start-10">
            <Card>
              <h2 className="text-h4 font-semibold">Hướng dẫn</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-body-md text-neutral-700">
                <li>Nêu rõ tuổi, triệu chứng, thời gian xuất hiện.</li>
                <li>Đính kèm ảnh xét nghiệm hoặc đơn thuốc nếu có.</li>
                <li>Chọn đúng chuyên khoa để bác sĩ phù hợp nhìn thấy.</li>
              </ul>
            </Card>
            <InfoBox icon={<Lock />}>
              <p className="font-semibold text-neutral-900">Bảo vệ dữ liệu cá nhân</p>
              <p className="mt-1">Che tên, mã bệnh nhân, số điện thoại trên ảnh trước khi tải lên. Câu hỏi hiển thị với mọi thành viên đã đăng nhập.</p>
            </InfoBox>
          </aside>
        </div>
      ) : (
        <div className={kind === 'question' ? 'mx-auto max-w-[845px]' : undefined}>{form}</div>
      )}

      {/* Desktop: hàng nút canh phải. Mobile: thanh hành động dính đáy, chia 1 : 2. */}
      <div className="fixed inset-x-0 bottom-0 z-[100] flex gap-3 border-t border-neutral-200 bg-white p-3 md:static md:mt-6 md:justify-end md:border-0 md:bg-transparent md:p-0">
        <Button variant="danger-outline" size="lg" className="flex-1 md:h-10 md:flex-none md:px-4 md:text-body-md" onClick={cancel}>Huỷ</Button>
        <Button variant="outline" size="lg" className="flex-1 md:h-10 md:flex-none md:px-4 md:text-body-md" onClick={() => setPreview(true)}>Xem trước</Button>
        <Button type="submit" size="lg" loading={loading} className="flex-[2] md:h-10 md:flex-none md:px-4 md:text-body-md">
          {existing ? 'Lưu thay đổi' : L.submit}
        </Button>
      </div>
      <div className="h-20 md:hidden" />

      <Modal open={discardOpen} onClose={() => setDiscardOpen(false)} title="Bỏ bản soạn?" tone="danger" size="sm"
        footer={<><Button variant="outline" onClick={() => setDiscardOpen(false)}>Tiếp tục soạn</Button><Button variant="danger" onClick={leave}>Bỏ bản soạn</Button></>}>
        <p className="text-body-md text-neutral-700">Nội dung chưa lưu sẽ mất.</p>
      </Modal>
      <Modal open={preview} onClose={() => setPreview(false)} title="Xem trước" size="lg">
        <p className="mb-4 text-caption text-neutral-700">Bản xem trước chỉ hiển thị trên thiết bị này, chưa tạo nội dung.</p>
        <h2 className="text-h2">{title || '(Chưa có tiêu đề)'}</h2>
        <div className="mt-3 flex flex-wrap gap-2">{tagIds.map((t) => <TagChip key={t} tagId={t} asLink={false} />)}</div>
        <div className="mt-4"><Markdown>{body || '_(Chưa có nội dung)_'}</Markdown></div>
        <div className="mt-4"><ImageGrid images={images} /></div>
      </Modal>
    </form>
  )
}
