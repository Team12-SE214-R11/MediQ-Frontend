import { ArrowLeft, MessageSquare } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { HttpApiError } from '../../api/client'
import {
  AdminRemoveButton,
  AuthorLine,
  BookmarkButton,
  Disclaimer,
  ImageGrid,
  Markdown,
  OwnerActions,
  PostCard,
  ReportButton,
  RevisionButton,
  TagChip,
  VoteControl,
} from '../../components/domain'
import { Badge, Card, ErrorBanner, SkeletonCard } from '../../components/ui'
import { useArticleDetail } from '../../hooks/useArticles'
import { useQuestionDetail } from '../../hooks/useQuestions'
import { useInfiniteTagContents } from '../../hooks/useTags'
import { NotFoundPage } from '../../layouts'
import { readingMinutes } from '../../lib/utils'
import { selectActiveUser, useAuthStore } from '../../store/auth'
import type { PostKind } from '../../types'
import { CommentSection } from './CommentSection'

const LIST_ROUTE = {
  question: { list: '/', listLabel: 'Về Câu hỏi' },
  article: { list: '/articles', listLabel: 'Về Bài viết' },
} as const

// ---------- WF-SOC-02 / 05 ----------
export function PostDetailView({ kind }: { kind: PostKind }) {
  const { id } = useParams()
  const me = useAuthStore(selectActiveUser)
  const navigate = useNavigate()
  const L = LIST_ROUTE[kind]

  const questionQuery = useQuestionDetail(kind === 'question' ? id : undefined)
  const articleQuery = useArticleDetail(kind === 'article' ? id : undefined)
  const activeQuery = kind === 'question' ? questionQuery : articleQuery
  const detail = activeQuery.data
  const firstTagId = detail?.tags[0]?.id ?? ''
  const admin = me?.role === 'ADMIN'
  const relatedQuery = useInfiniteTagContents(admin ? '' : firstTagId, 'ALL', 4) // ADMIN nhận 403 ở /tags/{id}/contents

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
    return (
      <div className="mx-auto max-w-[845px]">
        <ErrorBanner
          message={err instanceof Error ? err.message : 'Không tải được nội dung.'}
          onRetry={() => void activeQuery.refetch()}
        />
      </div>
    )
  }

  if (!detail || detail.status !== 'ACTIVE') return <NotFoundPage />

  const articleDetail = kind === 'article' ? articleQuery.data : undefined
  const related = (relatedQuery.data?.pages[0]?.items ?? []).filter((item) => item.id !== detail.id).slice(0, 3)
  const coverImage = kind === 'article' ? detail.images[0] : undefined
  const galleryImages = kind === 'article' ? detail.images.slice(1) : detail.images

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="min-w-0 lg:col-span-8">
        {!admin && (
          <Link to={L.list} className="mb-4 hidden h-11 items-center gap-2 text-body-md font-semibold text-primary-500 md:inline-flex">
            <ArrowLeft className="size-4" />{L.listLabel}
          </Link>
        )}
        <article className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm md:p-6">
          {kind === 'article' && (
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge tone="success">Bài viết chuyên môn</Badge>
              {articleDetail?.authorSpecialty && <Badge tone="info">{articleDetail.authorSpecialty}</Badge>}
            </div>
          )}
          <h1 className="text-h3 text-neutral-950 md:text-h2">{detail.title}</h1>
          <div className="mt-3 flex flex-wrap gap-2">
            {detail.tags.map((t) => <TagChip key={t.id} tag={t} />)}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <AuthorLine author={detail.author} date={detail.createdAt} edited={detail.edited} size={40} />
            {kind === 'article' && <span className="text-caption text-neutral-700">{readingMinutes(detail.body)} phút đọc</span>}
          </div>
          {coverImage && (
            <img
              src={coverImage.displayUrl}
              alt="Ảnh bìa bài viết"
              className="-mx-4 mt-4 aspect-video w-[calc(100%+2rem)] max-w-none object-cover md:mx-0 md:w-full md:rounded-lg"
            />
          )}
          <div className="mt-4 max-w-[720px]"><Markdown>{detail.body}</Markdown></div>
          {galleryImages.length > 0 && (
            <div className="mt-4">
              <ImageGrid images={galleryImages} label={kind === 'question' ? 'Ảnh do người hỏi cung cấp' : 'Ảnh minh hoạ'} />
            </div>
          )}
          {/* Câu hỏi không có vote, chỉ Lưu và Báo cáo (BR-18). */}
          <div className="mt-4 flex flex-wrap items-center gap-x-2 border-t border-neutral-200 pt-2">
            {articleDetail && (
              <VoteControl
                targetType="article"
                targetId={articleDetail.id}
                score={articleDetail.score}
                myVote={articleDetail.myVote}
                upvoteCount={articleDetail.upvoteCount}
                downvoteCount={articleDetail.downvoteCount}
              />
            )}
            <BookmarkButton
              postId={detail.id}
              targetType={kind === 'question' ? 'QUESTION' : 'ARTICLE'}
              bookmarked={detail.bookmarked}
            />
            <RevisionButton
              targetType={kind === 'question' ? 'QUESTION' : 'ARTICLE'}
              targetId={detail.id}
              revisionCount={detail.revisionCount}
              edited={detail.edited}
              label="Lịch sử chỉnh sửa"
              diff={kind === 'article'}
            />
            <OwnerActions postId={detail.id} kind={kind} authorId={detail.author.id} />
            {me?.id !== detail.author.id && (
              <ReportButton
                targetType={kind === 'question' ? 'QUESTION' : 'ARTICLE'}
                targetId={detail.id}
                targetLabel={detail.title}
              />
            )}
            <AdminRemoveButton targetType={kind} targetId={detail.id} onDone={() => navigate('/admin/reports')} />
          </div>
        </article>
        <div className="mt-4"><Disclaimer /></div>
        <CommentSection
          rootType={kind === 'question' ? 'QUESTION' : 'ARTICLE'}
          rootId={detail.id}
          totalCount={detail.commentCount}
        />
      </div>

      <aside className="space-y-4 lg:col-span-3 lg:col-start-10">
        <Card>
          <h2 className="text-h4 font-semibold">Chủ đề liên quan</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {detail.tags.map((t) => <TagChip key={t.id} tag={t} />)}
          </div>
        </Card>
        {related.length > 0 && !admin && (
          <section aria-label="Nội dung liên quan" className="space-y-3">
            <h2 className="text-h4 font-semibold">Nội dung liên quan</h2>
            {related.map((item) => <PostCard key={item.id} tagItem={item} />)}
          </section>
        )}
      </aside>

      {/* Mobile: thanh tương tác dính đáy cho bài viết */}
      {articleDetail && !admin && (
        <div className="fixed inset-x-0 bottom-0 z-[100] flex items-center justify-between border-t border-neutral-200 bg-white px-2 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] md:hidden">
          <VoteControl
            targetType="article"
            targetId={articleDetail.id}
            score={articleDetail.score}
            myVote={articleDetail.myVote}
            upvoteCount={articleDetail.upvoteCount}
            downvoteCount={articleDetail.downvoteCount}
          />
          <a href="#discussion-title" className="inline-flex h-11 items-center gap-2 px-2 text-body-md font-semibold text-neutral-700">
            <MessageSquare className="size-5" aria-hidden />{detail.commentCount}
          </a>
          <BookmarkButton postId={detail.id} targetType="ARTICLE" bookmarked={detail.bookmarked} />
        </div>
      )}
    </div>
  )
}
