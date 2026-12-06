import { ArrowLeft, MessageSquare } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  AdminRemoveButton,
  AuthorLine,
  BookmarkButton,
  CommentSection,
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
import { Badge, Card, SkeletonCard, useFakeLoading } from '../../components/ui'
import { NotFoundPage } from '../../layouts'
import { readingMinutes } from '../../lib/utils'
import { accountById, activeComments, useCurrentUser, useDb } from '../../mock/store'
import type { PostKind } from '../../types'

const LIST_ROUTE = {
  question: { list: '/', listLabel: 'Về Câu hỏi' },
  article: { list: '/articles', listLabel: 'Về Bài viết' },
} as const

// ---------- WF-SOC-02 / 05 ----------
export function PostDetailView({ kind }: { kind: PostKind }) {
  const { id } = useParams()
  const db = useDb()
  const me = useCurrentUser()
  const navigate = useNavigate()
  const loading = useFakeLoading(id ?? '')
  const post = db.posts.find((p) => p.id === id && p.kind === kind)
  const L = LIST_ROUTE[kind]
  if (loading) return <div className="mx-auto max-w-[845px]"><SkeletonCard /></div>
  if (!post || post.status !== 'ACTIVE') return <NotFoundPage />
  const author = accountById(db, post.authorId)
  const admin = me?.role === 'ADMIN'
  const related = db.posts.filter((p) => p.status === 'ACTIVE' && p.id !== post.id && p.tagIds.some((t) => post.tagIds.includes(t))).slice(0, 3)
  const commentCount = activeComments(db, post.id).length

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="min-w-0 lg:col-span-8">
        {!admin && <Link to={L.list} className="mb-4 hidden h-11 items-center gap-2 text-body-md font-semibold text-primary-500 md:inline-flex"><ArrowLeft className="size-4" />{L.listLabel}</Link>}
        <article className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm md:p-6">
          {kind === 'article' && <p className="mb-2"><Badge tone="success">Bài viết chuyên môn</Badge></p>}
          <h1 className="text-h3 text-neutral-950 md:text-h2">{post.title}</h1>
          <div className="mt-3 flex flex-wrap gap-2">{post.tagIds.map((t) => <TagChip key={t} tagId={t} />)}</div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <AuthorLine account={author} date={post.createdAt} edited={!!post.editedAt} size={40} />
            {kind === 'article' && <span className="text-caption text-neutral-700">{readingMinutes(post.body)} phút đọc</span>}
          </div>
          {kind === 'article' && post.images[0] && <img src={post.images[0]} alt="Ảnh bìa bài viết" className="-mx-4 mt-4 aspect-video w-[calc(100%+2rem)] max-w-none object-cover md:mx-0 md:w-full md:rounded-lg" />}
          <div className="mt-4 max-w-[720px]"><Markdown>{post.body}</Markdown></div>
          {post.images.length > (kind === 'article' ? 1 : 0) && <div className="mt-4"><ImageGrid images={kind === 'article' ? post.images.slice(1) : post.images} label={kind === 'question' ? 'Ảnh do người hỏi cung cấp' : 'Ảnh minh hoạ'} /></div>}
          {/* Câu hỏi không có vote, chỉ Lưu và Báo cáo (BR-18). */}
          <div className="mt-4 flex flex-wrap items-center gap-x-2 border-t border-neutral-200 pt-2">
            {kind === 'article' && <VoteControl targetType="article" targetId={post.id} />}
            <BookmarkButton postId={post.id} targetType={post.kind === 'article' ? 'ARTICLE' : 'QUESTION'} />
            <RevisionButton targetType="post" targetId={post.id} label="Lịch sử chỉnh sửa" diff={kind === 'article'} />
            <OwnerActions post={post} />
            {me?.id !== post.authorId && <ReportButton targetType={kind} targetId={post.id} />}
            <AdminRemoveButton targetType={kind} targetId={post.id} onDone={() => navigate('/admin/reports')} />
          </div>
        </article>
        <div className="mt-4"><Disclaimer /></div>
        <CommentSection post={post} />
      </div>

      <aside className="space-y-4 lg:col-span-3 lg:col-start-10">
        <Card>
          <h2 className="text-h4 font-semibold">Chủ đề liên quan</h2>
          <div className="mt-3 flex flex-wrap gap-2">{post.tagIds.map((t) => <TagChip key={t} tagId={t} />)}</div>
        </Card>
        {related.length > 0 && !admin && (
          <section aria-label="Nội dung liên quan" className="space-y-3">
            <h2 className="text-h4 font-semibold">Nội dung liên quan</h2>
            {related.map((p) => <PostCard key={p.id} post={p} />)}
          </section>
        )}
      </aside>

      {/* Mobile: thanh tương tác dính đáy cho bài viết */}
      {kind === 'article' && !admin && (
        <div className="fixed inset-x-0 bottom-0 z-[100] flex items-center justify-between border-t border-neutral-200 bg-white px-2 py-1 md:hidden">
          <VoteControl targetType="article" targetId={post.id} />
          <a href="#discussion-title" className="inline-flex h-11 items-center gap-2 px-2 text-body-md font-semibold text-neutral-700"><MessageSquare className="size-5" aria-hidden />{commentCount}</a>
          <BookmarkButton postId={post.id} targetType={post.kind === 'article' ? 'ARTICLE' : 'QUESTION'} />
        </div>
      )}
    </div>
  )
}
