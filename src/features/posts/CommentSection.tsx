import { Flag, ImagePlus, MessageSquare, MoreHorizontal, Pencil, Pin, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { type CommentDto, HttpApiError, type ImageInfo, type ReplyDto } from '../../api/client'
import {
  AdminRemoveButton,
  AuthorLine,
  ImageGrid,
  ImageUploader,
  Markdown,
  RevisionButton,
  VoteControl,
} from '../../components/domain'
import { Button, ErrorBanner, IconButton, Modal, SkeletonList, Textarea, toast } from '../../components/ui'
import { ReportModal } from '../reports/ReportModal'
import {
  useCreateComment,
  useDeleteComment,
  useInfiniteCommentReplies,
  useInfiniteRootComments,
  useReplyToComment,
  useUpdateComment,
} from '../../hooks/useSocialInteractions'
import { dedupeById } from '../../hooks/useTags'
import { LIMITS, cn } from '../../lib/utils'
import { DELETED_NAME } from '../../mock/store'
import { selectActiveUser, useAuthStore } from '../../store/auth'

type AnyComment = CommentDto | ReplyDto

function CommentComposer({
  rootType,
  rootId,
  parentId,
  onDone,
  autoFocus,
}: {
  rootType: 'QUESTION' | 'ARTICLE'
  rootId: string
  parentId: string | null
  onDone?: () => void
  autoFocus?: boolean
}) {
  const [content, setContent] = useState('')
  const [images, setImages] = useState<ImageInfo[]>([])
  const [showImages, setShowImages] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const createComment = useCreateComment(rootType, rootId)
  const replyToComment = useReplyToComment(rootType, rootId, parentId ?? '')
  const loading = parentId ? replyToComment.isPending : createComment.isPending

  const submit = async () => {
    const trimmed = content.trim()
    if (!trimmed || uploading) return
    setError(null)
    const imageIds = images.map((img) => img.imageId)
    try {
      if (parentId) {
        await replyToComment.mutateAsync({ content: trimmed, imageIds })
      } else {
        await createComment.mutateAsync({ content: trimmed, imageIds })
      }
      setContent('')
      setImages([])
      setShowImages(false)
      toast.success(parentId ? 'Đã gửi trả lời' : 'Đã gửi bình luận')
      onDone?.()
    } catch (err) {
      if (err instanceof HttpApiError) {
        setError(err.fieldError('content') ?? err.fieldError('imageIds') ?? err.message)
      } else {
        setError(err instanceof Error ? err.message : 'Không thể gửi bình luận.')
      }
    }
  }

  return (
    <div className="space-y-3">
      <Textarea
        aria-label={parentId ? 'Viết trả lời' : 'Viết bình luận'}
        placeholder={parentId ? 'Viết trả lời…' : 'Viết bình luận…'}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        max={LIMITS.commentBody}
        error={error}
        autoFocus={autoFocus}
      />
      {showImages && (
        <ImageUploader
          images={images}
          onChange={setImages}
          max={LIMITS.commentImages}
          label="Ảnh bình luận"
          onUploadingChange={setUploading}
        />
      )}
      <div className="flex flex-wrap justify-end gap-3">
        {!showImages && (
          <Button variant="ghost" icon={<ImagePlus className="size-4" />} onClick={() => setShowImages(true)}>
            Ảnh (0/{LIMITS.commentImages})
          </Button>
        )}
        {onDone && <Button variant="outline" onClick={onDone}>Huỷ</Button>}
        <Button
          variant={parentId ? 'primary' : 'secondary'}
          loading={loading}
          disabled={!content.trim() || uploading}
          onClick={() => void submit()}
        >
          Gửi
        </Button>
      </div>
    </div>
  )
}

function CommentNode({
  comment,
  rootType,
  rootId,
  parentAuthorName,
  level,
}: {
  comment: AnyComment
  rootType: 'QUESTION' | 'ARTICLE'
  rootId: string
  parentAuthorName?: string
  level: number
}) {
  const me = useAuthStore(selectActiveUser)
  const doctor = comment.author.verifiedDoctor === true && comment.author.displayName !== DELETED_NAME
  const [expanded, setExpanded] = useState(level < 2 && comment.replyCount > 0)
  const [replying, setReplying] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(comment.content)
  const [editImages, setEditImages] = useState<ImageInfo[]>(comment.images)
  const [removedIds, setRemovedIds] = useState<string[]>([])
  const [editUploading, setEditUploading] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    const closeOutside = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false)
    }
    const closeEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('mousedown', closeOutside)
    document.addEventListener('keydown', closeEsc)
    return () => {
      document.removeEventListener('mousedown', closeOutside)
      document.removeEventListener('keydown', closeEsc)
    }
  }, [menu])

  const repliesQuery = useInfiniteCommentReplies(comment.id, expanded)
  const updateComment = useUpdateComment(rootType, rootId, comment.parentCommentId)
  const deleteComment = useDeleteComment(rootType, rootId, comment.parentCommentId)

  const mine = me?.id === comment.author.id
  const canInteract = !!me && me.role !== 'ADMIN'
  const replies = dedupeById(repliesQuery.data?.pages.flatMap((p) => p.items) ?? [])
  const existingImageIds = comment.images.map((img) => img.imageId)

  const openEdit = () => {
    setDraft(comment.content)
    setEditImages(comment.images)
    setRemovedIds([])
    setEditError(null)
    setEditing(true)
  }

  const toggleRemoveExisting = (imageId: string) => {
    setRemovedIds((prev) => (prev.includes(imageId) ? prev.filter((id) => id !== imageId) : [...prev, imageId]))
  }

  const save = async () => {
    const trimmed = draft.trim()
    if (!trimmed || editUploading) return
    setEditError(null)
    const removedSet = new Set(removedIds)
    const finalImageIds = editImages.filter((img) => !removedSet.has(img.imageId)).map((img) => img.imageId)
    try {
      await updateComment.mutateAsync({ commentId: comment.id, content: trimmed, imageIds: finalImageIds })
      setEditing(false)
      toast.success('Đã lưu chỉnh sửa')
    } catch (err) {
      if (err instanceof HttpApiError) {
        setEditError(err.fieldError('content') ?? err.fieldError('imageIds') ?? err.message)
      } else {
        setEditError(err instanceof Error ? err.message : 'Không thể lưu chỉnh sửa.')
      }
    }
  }

  const remove = async () => {
    try {
      await deleteComment.mutateAsync(comment.id)
      setConfirmDel(false)
      toast.success('Đã xoá bình luận')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xoá bình luận.')
    }
  }

  return (
    // Thụt lề tối đa 3 cấp; cấp sâu hơn giữ lề và hiện @mention (WF-SOC-02).
    <li
      id={`comment-${comment.id}`}
      className={cn(
        'min-w-0 scroll-mt-20',
        level > 0 && level <= 3 && 'ml-3 border-l-2 pl-2.5 md:ml-6 md:pl-4',
        level > 0 && level <= 3 && (doctor ? 'border-teal-500' : 'border-neutral-300'),
      )}
    >
      <div className={cn('min-w-0 rounded-lg border p-3 md:p-4', doctor ? 'border-teal-500 border-l-4 border-l-teal-600 bg-teal-50' : 'border-neutral-200 bg-white')}>
        {doctor && level === 0 && (
          <p className="mb-3 flex items-center gap-2 text-caption font-semibold text-teal-800">
            <Pin className="size-4" aria-hidden />Phản hồi chuyên môn từ Bác sĩ
          </p>
        )}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <AuthorLine author={comment.author} date={comment.createdAt} edited={comment.edited} size={40} />
          </div>
          {canInteract && (
            <div ref={menuRef} className="relative shrink-0">
              <IconButton label="Tuỳ chọn bình luận" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                <MoreHorizontal className="size-5" />
              </IconButton>
              {menu && (
                <ul role="menu" className="absolute right-0 z-[500] w-48 rounded-md border border-neutral-200 bg-white py-1 shadow-md" onClick={() => setMenu(false)}>
                  {mine && (
                    <li role="none">
                      <button type="button" role="menuitem" className="flex h-11 w-full items-center gap-2 px-3 text-body-md hover:bg-neutral-100" onClick={openEdit}>
                        <Pencil className="size-4" />Chỉnh sửa
                      </button>
                    </li>
                  )}
                  {mine && (
                    <li role="none">
                      <button type="button" role="menuitem" className="flex h-11 w-full items-center gap-2 px-3 text-body-md text-danger-700 hover:bg-neutral-100" onClick={() => setConfirmDel(true)}>
                        <Trash2 className="size-4" />Xoá
                      </button>
                    </li>
                  )}
                  {!mine && me?.role !== 'ADMIN' && (
                    <li role="none">
                      <button type="button" role="menuitem" className="flex h-11 w-full items-center gap-2 px-3 text-body-md hover:bg-neutral-100" onClick={() => setReporting(true)}>
                        <Flag className="size-4 text-danger-700" />Báo cáo
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="mt-3">
          {editing ? (
            <div className="space-y-3">
              <Textarea
                aria-label="Chỉnh sửa bình luận"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                max={LIMITS.commentBody}
                error={editError}
              />
              <ImageUploader
                images={editImages}
                onChange={setEditImages}
                max={LIMITS.commentImages}
                label="Ảnh bình luận"
                existingIds={existingImageIds}
                removedIds={removedIds}
                onToggleRemoveExisting={toggleRemoveExisting}
                onUploadingChange={setEditUploading}
              />
              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setEditing(false)}>Huỷ</Button>
                <Button loading={updateComment.isPending} disabled={!draft.trim() || editUploading} onClick={() => void save()}>
                  Lưu thay đổi
                </Button>
              </div>
            </div>
          ) : (
            <>
              {level > 3 && parentAuthorName && (
                <p className="mb-1 text-body-md font-semibold text-primary-500">@{parentAuthorName}</p>
              )}
              <Markdown>{comment.content}</Markdown>
              {comment.images.length > 0 && (
                <div className="mt-3">
                  <ImageGrid images={comment.images} label="Ảnh bình luận" />
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-2">
          <VoteControl
            targetType="comment"
            targetId={comment.id}
            score={comment.score}
            myVote={comment.myVote}
            upvoteCount={comment.upvoteCount}
            downvoteCount={comment.downvoteCount}
            rootType={rootType}
            rootId={rootId}
          />
          {canInteract && (
            <button
              type="button"
              onClick={() => setReplying((r) => !r)}
              className="inline-flex h-11 items-center gap-2 rounded-md px-2 text-body-md font-semibold text-neutral-700 hover:bg-neutral-100"
            >
              <MessageSquare className="size-5" aria-hidden />Trả lời
            </button>
          )}
          <RevisionButton targetType="COMMENT" targetId={comment.id} edited={comment.edited} />
          <AdminRemoveButton targetType="comment" targetId={comment.id} />
        </div>

        {/* Tách ReportModal khỏi dropdown menu để không bị unmount khi đóng menu. */}
        <ReportModal open={reporting} onClose={() => setReporting(false)} targetType="COMMENT" targetId={comment.id} />

        <Modal
          open={confirmDel}
          onClose={() => setConfirmDel(false)}
          title="Xoá bình luận?"
          tone="danger"
          size="sm"
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmDel(false)}>Huỷ</Button>
              <Button variant="danger" loading={deleteComment.isPending} onClick={() => void remove()}>Xoá bình luận</Button>
            </>
          }
        >
          <p className="text-body-md text-neutral-700">Bình luận này và mọi trả lời bên dưới sẽ bị xoá và không thể khôi phục.</p>
        </Modal>

        {replying && (
          <div className="mt-3">
            <CommentComposer
              rootType={rootType}
              rootId={rootId}
              parentId={comment.id}
              onDone={() => {
                setReplying(false)
                setExpanded(true)
              }}
              autoFocus
            />
          </div>
        )}
      </div>

      {comment.replyCount > 0 && !expanded && (
        <div className="mt-2 ml-4 md:ml-6">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="h-11 rounded-md px-3 text-body-md font-semibold text-primary-500 hover:bg-neutral-100"
          >
            Xem {comment.replyCount} trả lời
          </button>
        </div>
      )}

      {expanded && (
        <div className="mt-3">
          {repliesQuery.isLoading ? (
            <div className="ml-4 md:ml-6"><SkeletonList count={1} /></div>
          ) : repliesQuery.isError && replies.length === 0 ? (
            <div className="ml-4 md:ml-6">
              <ErrorBanner
                message={repliesQuery.error.message || 'Không tải được câu trả lời.'}
                onRetry={() => void repliesQuery.refetch()}
              />
            </div>
          ) : replies.length > 0 ? (
            <ul className="space-y-3">
              {replies.map((reply) => (
                <CommentNode
                  key={reply.id}
                  comment={reply}
                  rootType={rootType}
                  rootId={rootId}
                  parentAuthorName={comment.author.displayName}
                  level={level + 1}
                />
              ))}
              {repliesQuery.hasNextPage && (
                <li className="ml-4 md:ml-6">
                  {repliesQuery.isFetchNextPageError ? (
                    <ErrorBanner
                      message="Không tải thêm được trả lời."
                      onRetry={() => void repliesQuery.fetchNextPage()}
                    />
                  ) : (
                    <Button
                      variant="ghost"
                      loading={repliesQuery.isFetchingNextPage}
                      onClick={() => void repliesQuery.fetchNextPage()}
                    >
                      {repliesQuery.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm trả lời'}
                    </Button>
                  )}
                </li>
              )}
            </ul>
          ) : null}
        </div>
      )}
    </li>
  )
}

export function CommentSection({
  rootType,
  rootId,
  totalCount,
}: {
  rootType: 'QUESTION' | 'ARTICLE'
  rootId: string
  totalCount: number
}) {
  const me = useAuthStore(selectActiveUser)
  const { hash } = useLocation()
  const commentsQuery = useInfiniteRootComments(rootType, rootId)
  const roots = dedupeById(commentsQuery.data?.pages.flatMap((p) => p.items) ?? [])

  useEffect(() => {
    if (!hash.startsWith('#comment-')) return
    const target = document.getElementById(hash.slice(1))
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [hash, roots.length])

  return (
    <section aria-labelledby="discussion-title" className="mt-8">
      <h2 id="discussion-title" className="text-h3 text-neutral-900">Thảo luận ({totalCount})</h2>

      {commentsQuery.isLoading ? (
        <div className="mt-4"><SkeletonList count={2} /></div>
      ) : commentsQuery.isError && roots.length === 0 ? (
        <div className="mt-4">
          <ErrorBanner
            message={commentsQuery.error.message || 'Không tải được danh sách bình luận.'}
            onRetry={() => void commentsQuery.refetch()}
          />
        </div>
      ) : roots.length === 0 ? (
        <p className="mt-4 rounded-lg border border-neutral-200 bg-white p-6 text-center text-body-md text-neutral-700">
          Chưa có bình luận nào. Hãy là người đầu tiên chia sẻ.
        </p>
      ) : (
        <>
          <ul className="mt-4 space-y-4">
            {roots.map((c) => (
              <CommentNode key={c.id} comment={c} rootType={rootType} rootId={rootId} level={0} />
            ))}
          </ul>
          {commentsQuery.hasNextPage && (
            <div className="mt-4 text-center">
              {commentsQuery.isFetchNextPageError ? (
                <ErrorBanner
                  message="Không tải thêm được bình luận."
                  onRetry={() => void commentsQuery.fetchNextPage()}
                />
              ) : (
                <Button
                  variant="outline"
                  loading={commentsQuery.isFetchingNextPage}
                  onClick={() => void commentsQuery.fetchNextPage()}
                >
                  {commentsQuery.isFetchingNextPage ? 'Đang tải thêm…' : 'Xem thêm bình luận'}
                </Button>
              )}
            </div>
          )}
        </>
      )}

      {me && me.role !== 'ADMIN' && (
        <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-4 md:p-6">
          <CommentComposer rootType={rootType} rootId={rootId} parentId={null} />
        </div>
      )}
    </section>
  )
}
