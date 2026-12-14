import { ArrowLeft, Info, Lock } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { type ArticleDetail, HttpApiError, type ImageInfo, type QuestionDetail } from '../../api/client'
import {
  Disclaimer,
  ImageGrid,
  ImageUploader,
  Markdown,
  TagChip,
  TagPicker,
} from '../../components/domain'
import { Button, Card, ErrorBanner, InfoBox, Modal, SkeletonCard, TextInput, toast } from '../../components/ui'
import { useArticleDetail, useCreateArticle, useUpdateArticle } from '../../hooks/useArticles'
import { useCreateQuestion, useQuestionDetail, useUpdateQuestion } from '../../hooks/useQuestions'
import { NotFoundPage } from '../../layouts'
import { LIMITS, formatDateTime } from '../../lib/utils'
import { useCurrentUser } from '../../mock/store'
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

const draftKey = (kind: PostKind, userId: string) => `mediq-draft-${kind}-${userId}`

function readSavedDraft(key: string): { title: string; body: string; tagIds: string[] } | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<{ title: string; body: string; tagIds: string[] }>
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      body: typeof parsed.body === 'string' ? parsed.body : '',
      tagIds: Array.isArray(parsed.tagIds) ? parsed.tagIds : [],
    }
  } catch {
    return null
  }
}

function PostFormInner({
  kind,
  mode,
  userId,
  existing,
}: {
  kind: PostKind
  mode: 'create' | 'edit'
  userId: string
  existing?: QuestionDetail | ArticleDetail
}) {
  const navigate = useNavigate()
  const L = LABEL[kind]
  const storageKey = draftKey(kind, userId)
  const saved = mode === 'create' ? readSavedDraft(storageKey) : null

  const [title, setTitle] = useState(existing?.title ?? saved?.title ?? '')
  const [body, setBody] = useState(existing?.body ?? saved?.body ?? '')
  const [tagIds, setTagIds] = useState<string[]>(existing?.tags.map((t) => t.id) ?? saved?.tagIds ?? [])
  const [images, setImages] = useState<ImageInfo[]>(existing?.images ?? [])
  const [removedIds, setRemovedIds] = useState<string[]>([])
  const [imagesUploading, setImagesUploading] = useState(false)
  const [touched, setTouched] = useState(false)
  const [preview, setPreview] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [keepDraft, setKeepDraft] = useState(Boolean(saved))
  const [draftAt, setDraftAt] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<HttpApiError | null>(null)

  const createQuestion = useCreateQuestion()
  const updateQuestion = useUpdateQuestion(existing?.id ?? '')
  const createArticle = useCreateArticle()
  const updateArticle = useUpdateArticle(existing?.id ?? '')
  const loading =
    createQuestion.isPending || updateQuestion.isPending || createArticle.isPending || updateArticle.isPending

  const maxBody = kind === 'question' ? LIMITS.questionBody : LIMITS.articleBody
  const maxImages = kind === 'question' ? LIMITS.questionImages : LIMITS.articleImages
  const existingImageIds = existing?.images.map((img) => img.imageId) ?? []
  const removedSet = new Set(removedIds)
  const activeImages = images.filter((img) => !removedSet.has(img.imageId))

  const dirty =
    title !== (existing?.title ?? '') ||
    body !== (existing?.body ?? '') ||
    removedIds.length > 0 ||
    images.length !== (existing?.images.length ?? 0)

  // Nháp chỉ lưu văn bản & Tag trên thiết bị của cùng tài khoản khi được chọn (WF-SOC-04).
  useEffect(() => {
    if (mode !== 'create' || !keepDraft) return
    const t = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ title, body, tagIds }))
        setDraftAt(new Date().toISOString())
      } catch {
        // Ignore storage quota errors cleanly so editing is never blocked.
      }
    }, 600)
    return () => clearTimeout(t)
  }, [keepDraft, title, body, tagIds, mode, storageKey])

  const errs = {
    title: !title.trim() ? 'Tiêu đề không được để trống.' : title.length > LIMITS.title ? `Tiêu đề tối đa ${LIMITS.title} ký tự.` : null,
    body: !body.trim() ? 'Nội dung không được để trống.' : body.length > maxBody ? 'Nội dung vượt quá giới hạn.' : null,
    tags:
      tagIds.length === 0
        ? 'Cần chọn ít nhất một thẻ chuyên khoa.'
        : tagIds.length > 5
          ? 'Chỉ được chọn tối đa 5 thẻ chuyên khoa.'
          : null,
  }

  const toggleKeepDraft = (checked: boolean) => {
    setKeepDraft(checked)
    if (!checked) {
      localStorage.removeItem(storageKey)
      setDraftAt(null)
    }
  }

  const toggleRemoveExisting = (imageId: string) => {
    setRemovedIds((prev) => (prev.includes(imageId) ? prev.filter((id) => id !== imageId) : [...prev, imageId]))
  }

  const leave = () => navigate(existing ? `/${L.path}/${existing.id}` : L.list)
  const cancel = () => (dirty ? setDiscardOpen(true) : leave())

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    setSubmitError(null)
    if (imagesUploading) {
      toast.warning('Vui lòng chờ tải ảnh hoàn tất trước khi đăng.')
      return
    }
    if (Object.values(errs).some(Boolean)) {
      toast.error('Vui lòng kiểm tra các trường được đánh dấu.')
      return
    }
    const payload = {
      title: title.trim(),
      body: body.trim(),
      tagIds,
      imageIds: activeImages.map((img) => img.imageId),
    }
    try {
      const savedPost =
        kind === 'question'
          ? existing
            ? await updateQuestion.mutateAsync(payload)
            : await createQuestion.mutateAsync(payload)
          : existing
            ? await updateArticle.mutateAsync(payload)
            : await createArticle.mutateAsync(payload)

      localStorage.removeItem(storageKey)
      toast.success(
        existing
          ? 'Đã lưu thay đổi và tạo phiên bản mới'
          : kind === 'question'
            ? 'Đã đăng câu hỏi'
            : 'Đã xuất bản bài viết',
      )
      navigate(`/${L.path}/${savedPost.id}`)
    } catch (err) {
      if (err instanceof HttpApiError) {
        setSubmitError(err)
        toast.error(err.message)
      } else {
        const msg = err instanceof Error ? err.message : 'Không thể lưu nội dung. Vui lòng thử lại.'
        setSubmitError(new HttpApiError(500, msg))
        toast.error(msg)
      }
    }
  }

  const titleError = (touched ? errs.title : null) ?? submitError?.fieldError('title') ?? null
  const bodyError = (touched ? errs.body : null) ?? submitError?.fieldError('body') ?? null
  const tagsError = (touched ? errs.tags : null) ?? submitError?.fieldError('tagIds') ?? null
  const imageIdsError = submitError?.fieldError('imageIds') ?? null

  const form = (
    <Card className="space-y-6">
      {submitError && <ErrorBanner message={submitError.message} />}
      <TextInput
        label="Tiêu đề"
        required
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        max={LIMITS.title}
        error={titleError}
        placeholder={kind === 'question' ? 'Ví dụ: Bé 3 tuổi sốt 2 ngày rồi nổi ban, có nguy hiểm không?' : 'Tiêu đề bài viết'}
      />
      <MarkdownEditor
        label={L.bodyLabel}
        required
        value={body}
        onChange={setBody}
        max={maxBody}
        error={bodyError}
        minHeightClass={kind === 'article' ? 'min-h-[420px]' : 'min-h-48 md:min-h-60'}
        hint="Hỗ trợ Markdown (bảng, trích dẫn, công thức). Không chia sẻ họ tên đầy đủ, số điện thoại hay địa chỉ trong nội dung."
        placeholder={kind === 'question' ? 'Mô tả triệu chứng, thời gian xuất hiện, thuốc đã dùng…' : 'Soạn thảo bài viết y khoa bằng Markdown…'}
      />
      <TagPicker
        value={tagIds}
        onChange={setTagIds}
        selectedTags={existing?.tags}
        maxTags={5}
        error={tagsError}
      />
      <div>
        <ImageUploader
          images={images}
          onChange={setImages}
          max={maxImages}
          label={kind === 'question' ? 'Ảnh xét nghiệm, đơn thuốc' : 'Ảnh minh hoạ'}
          existingIds={existingImageIds}
          removedIds={removedIds}
          onToggleRemoveExisting={toggleRemoveExisting}
          onUploadingChange={setImagesUploading}
        />
        {imageIdsError && <p role="alert" className="mt-2 text-caption text-danger-700">{imageIdsError}</p>}
      </div>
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
      {mode === 'edit' && (
        <InfoBox icon={<Info />}>Lần lưu này sẽ tạo một phiên bản mới trong lịch sử chỉnh sửa. Các phiên bản cũ được giữ nguyên.</InfoBox>
      )}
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
      <div className="fixed inset-x-0 bottom-0 z-[100] flex gap-3 border-t border-neutral-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:static md:mt-6 md:justify-end md:border-0 md:bg-transparent md:p-0">
        <Button variant="danger-outline" size="lg" className="flex-1 md:h-10 md:flex-none md:px-4 md:text-body-md" onClick={cancel}>Huỷ</Button>
        <Button variant="outline" size="lg" className="flex-1 md:h-10 md:flex-none md:px-4 md:text-body-md" onClick={() => setPreview(true)}>Xem trước</Button>
        <Button type="submit" size="lg" loading={loading} disabled={imagesUploading} className="flex-[2] md:h-10 md:flex-none md:px-4 md:text-body-md">
          {existing ? 'Lưu thay đổi' : L.submit}
        </Button>
      </div>
      <div className="h-20 md:hidden" />

      <Modal
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="Bỏ bản soạn?"
        tone="danger"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setDiscardOpen(false)}>Tiếp tục soạn</Button>
            <Button variant="danger" onClick={leave}>Bỏ bản soạn</Button>
          </>
        }
      >
        <p className="text-body-md text-neutral-700">Nội dung chưa lưu sẽ mất.</p>
      </Modal>
      <Modal open={preview} onClose={() => setPreview(false)} title="Xem trước" size="lg">
        <p className="mb-4 text-caption text-neutral-700">Bản xem trước chỉ hiển thị trên thiết bị này, chưa tạo nội dung.</p>
        <h2 className="text-h2">{title || '(Chưa có tiêu đề)'}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {tagIds.map((t) => {
            const matched = existing?.tags.find((x) => x.id === t)
            return <TagChip key={t} tagId={t} tag={matched} asLink={false} />
          })}
        </div>
        <div className="mt-4"><Markdown>{body || '_(Chưa có nội dung)_'}</Markdown></div>
        <div className="mt-4"><ImageGrid images={activeImages} /></div>
      </Modal>
    </form>
  )
}

// ---------- WF-SOC-01 / 03 / 04 / 06 ----------
export function PostFormView({ kind, mode }: { kind: PostKind; mode: 'create' | 'edit' }) {
  const { id } = useParams()
  const me = useCurrentUser()!

  // BR-06: chỉ VERIFIED_DOCTOR mới được tạo hoặc sửa bài viết chuyên môn.
  const doctorAllowed = kind !== 'article' || me.role === 'VERIFIED_DOCTOR'
  const questionQuery = useQuestionDetail(mode === 'edit' && kind === 'question' ? id : undefined)
  const articleQuery = useArticleDetail(mode === 'edit' && kind === 'article' && doctorAllowed ? id : undefined)
  const activeQuery = kind === 'question' ? questionQuery : articleQuery

  if (!doctorAllowed) {
    return <Navigate to="/403" replace />
  }

  if (mode === 'edit') {
    if (activeQuery.isLoading) {
      return (
        <div className="mx-auto max-w-[845px]">
          <SkeletonCard />
        </div>
      )
    }
    if (activeQuery.isError) {
      const err = activeQuery.error
      if (err instanceof HttpApiError && err.status === 404) return <NotFoundPage />
      if (err instanceof HttpApiError && err.status === 403) return <Navigate to="/403" replace />
      return (
        <div className="mx-auto max-w-[845px]">
          <ErrorBanner
            message={err instanceof Error ? err.message : 'Không tải được dữ liệu để chỉnh sửa.'}
            onRetry={() => void activeQuery.refetch()}
          />
        </div>
      )
    }
    const existing = activeQuery.data
    if (!existing) return <NotFoundPage />
    if (existing.author.id !== me.id) return <Navigate to="/403" replace />
    return <PostFormInner key={existing.id} kind={kind} mode="edit" userId={me.id} existing={existing} />
  }

  return <PostFormInner key={`create-${kind}-${me.id}`} kind={kind} mode="create" userId={me.id} />
}
