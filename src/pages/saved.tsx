import { BookOpen, BookmarkX, MessageCircleQuestion, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import type { BookmarkItem } from '../api/bookmarks'
import { Avatar, Badge, Breadcrumb, Button, Card, EmptyState, ErrorBanner, SkeletonList } from '../components/ui'
import { useBookmarkMutation, useBookmarkStatus, useBookmarks } from '../hooks/use-bookmarks'
import { timeAgo } from '../lib/utils'

function SavedItem({ item }: { item: BookmarkItem }) {
  const remove = useBookmarkMutation()
  const { pending } = useBookmarkStatus(item.targetType, item.targetId, true)
  const available = item.contentAvailable
  const author = available ? item.author : null
  const isArticle = item.targetType === 'ARTICLE'
  return (
    <li>
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge icon={isArticle ? <BookOpen className="size-3.5" aria-hidden /> : <MessageCircleQuestion className="size-3.5" aria-hidden />}>{isArticle ? 'Bài viết' : 'Câu hỏi'}</Badge>
            <span className="text-caption text-neutral-700">Đã lưu {timeAgo(item.bookmarkedAt).toLowerCase()}</span>
          </div>
          <h2 className="text-h4 break-words text-neutral-900">
            {available ? <Link to={`/${isArticle ? 'articles' : 'questions'}/${item.targetId}`} className="hover:text-primary-700 hover:underline">{item.title}</Link> : '[Nội dung đã bị xoá]'}
          </h2>
          {author && (
            <div className="flex flex-wrap items-center gap-2">
              <Avatar name={author.displayName} src={author.avatarUrl} size={32} ring={author.verifiedDoctor} />
              <Link to={author.verifiedDoctor ? `/doctor/${author.id}` : `/users/${author.id}`} className="text-body-md font-semibold break-words text-neutral-700 hover:underline">{author.displayName}</Link>
              {author.verifiedDoctor && <Badge tone="success" icon={<ShieldCheck className="size-3.5" aria-hidden />}>Bác sĩ đã xác minh</Badge>}
            </div>
          )}
          {!available && <p className="text-body-md text-neutral-700">Nội dung này không còn khả dụng. Bạn vẫn có thể bỏ lưu.</p>}
        </div>
        <Button variant="outline" className="w-full sm:w-auto" loading={pending} disabled={pending} aria-label={`Bỏ lưu ${available ? item.title : 'nội dung đã bị xoá'}`} onClick={() => remove.mutate({ targetType: item.targetType, targetId: item.targetId, bookmarked: false })}>Bỏ lưu</Button>
      </Card>
    </li>
  )
}

export function SavedPage() {
  const bookmarks = useBookmarks()
  const items = bookmarks.data?.pages.flatMap((page) => page.items) ?? []
  const hasData = !!bookmarks.data
  return (
    <div className="mx-auto max-w-[845px]">
      <Breadcrumb items={[{ label: 'Trang chủ', to: '/' }, { label: 'Hồ sơ của tôi', to: '/profile' }, 'Đã lưu']} />
      <h1 className="text-h2 text-primary-900 md:text-h1">Đã lưu</h1>
      <p className="mt-1 mb-4 text-body-md text-neutral-700">Sắp xếp: mới lưu nhất trước</p>
      <p className="sr-only" role="status" aria-live="polite">{hasData ? `Đang hiển thị ${items.length} mục đã lưu.` : 'Đang tải nội dung đã lưu.'}</p>
      {bookmarks.isPending ? <SkeletonList /> : !hasData && bookmarks.isError ? (
        <ErrorBanner message={bookmarks.error.message || 'Không tải được nội dung đã lưu.'} onRetry={() => { void bookmarks.refetch() }} />
      ) : (
        <>
          {bookmarks.isError && <div className="mb-4"><ErrorBanner message={bookmarks.error.message || 'Chưa thể tải thêm nội dung đã lưu.'} onRetry={() => { void (bookmarks.isFetchNextPageError ? bookmarks.fetchNextPage() : bookmarks.refetch()) }} /></div>}
          {items.length === 0 && !bookmarks.hasNextPage && <EmptyState icon={<BookmarkX />} title="Chưa lưu nội dung nào" description="Bấm Lưu trên câu hỏi hoặc bài viết để xem lại tại đây." action={<Link to="/" className="font-semibold text-primary-500 underline">Khám phá câu hỏi</Link>} />}
          <ul className="space-y-3 md:space-y-4" aria-label="Nội dung đã lưu">
            {items.map((item) => <SavedItem key={`${item.targetType}:${item.targetId}`} item={item} />)}
          </ul>
          {bookmarks.hasNextPage && <div className="mt-6 text-center"><Button variant="outline" loading={bookmarks.isFetchingNextPage} disabled={bookmarks.isFetching} onClick={() => { void bookmarks.fetchNextPage() }}>Xem thêm</Button></div>}
        </>
      )}
    </div>
  )
}
