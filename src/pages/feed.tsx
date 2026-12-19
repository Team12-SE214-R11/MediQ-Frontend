import { FileQuestion, Hash, PenLine, Plus, SearchX, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { GlobalSearchItem, GlobalSearchParams } from '../api/client'
import { ArticleCard, AuthorLine, DoctorBadge, PostCard, QuestionCard, SectionTitle, TagChip } from '../components/domain'
import { Avatar, Badge, Button, Card, Drawer, EmptyState, ErrorBanner, Pagination, Select, SkeletonList, Tabs } from '../components/ui'
import { useInfiniteArticles } from '../hooks/useArticles'
import { useInfiniteQuestions } from '../hooks/useQuestions'
import { useDebouncedValue, useGlobalSearch } from '../hooks/useSearch'
import { dedupeById, useInfiniteTagContents, useTags } from '../hooks/useTags'
import { BrowseLayout } from '../layouts'
import { LIMITS, cn } from '../lib/utils'
import { useCurrentUser } from '../store/auth'

function InfiniteScrollSentinel({
  hasMore,
  loading,
  hasError,
  onLoadMore,
  onRetry,
}: {
  hasMore: boolean
  loading: boolean
  hasError: boolean
  onLoadMore: () => void
  onRetry: () => void
}) {
  const sentinelRef = useRef<HTMLDivElement>(null)
  const onLoadMoreRef = useRef(onLoadMore)
  useEffect(() => {
    onLoadMoreRef.current = onLoadMore
  }, [onLoadMore])

  useEffect(() => {
    const node = sentinelRef.current
    if (!node || !hasMore || loading || hasError || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMoreRef.current()
        }
      },
      { rootMargin: '200px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasMore, loading, hasError])

  if (!hasMore && !hasError) return null

  return (
    <div ref={sentinelRef} className="col-span-full pt-2 text-center">
      {hasError ? (
        <ErrorBanner message="Không tải thêm được dữ liệu." onRetry={onRetry} />
      ) : (
        <Button variant="outline" loading={loading} onClick={onLoadMore}>
          {loading ? 'Đang tải thêm…' : 'Tải thêm'}
        </Button>
      )}
    </div>
  )
}

function TagRail({ basePath = '/' }: { basePath?: '/' | '/articles' }) {
  const tagsQuery = useTags({ page: 1, size: LIMITS.pageSize })
  const tags = tagsQuery.data?.items ?? []
  return (
    <Card>
      <h2 className="text-h4 font-semibold">Chủ đề</h2>
      {tagsQuery.isLoading ? (
        <p className="mt-3 text-body-md text-neutral-500">Đang tải chủ đề…</p>
      ) : tagsQuery.isError ? (
        <div className="mt-3">
          <ErrorBanner message="Không tải được chủ đề." onRetry={() => void tagsQuery.refetch()} />
        </div>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {tags.map((t) => (
            <li key={t.id}>
              <TagChip tag={{ id: t.id, name: t.name }} to={`${basePath}?tag=${t.id}`} />
            </li>
          ))}
        </ul>
      )}
      <Link to="/tags" className="mt-2 inline-flex min-h-11 items-center text-body-md font-semibold text-primary-500 underline">
        Xem tất cả chủ đề
      </Link>
    </Card>
  )
}

/** Bộ lọc Tag: select trên desktop, Drawer đáy trên mobile (Mobile-Responsive-Specs mục IV.3). */
function TagFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const tagsQuery = useTags({ page: 1, size: LIMITS.pageSize })
  const tags = tagsQuery.data?.items ?? []
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="hidden md:block">
        <Select label="Lọc theo chủ đề" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Tất cả chủ đề</option>
          {tags.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </Select>
      </div>
      <Button variant="outline" className="h-11 md:hidden" icon={<SlidersHorizontal className="size-4" />} onClick={() => setOpen(true)}>
        Lọc{value && ' (1)'}
      </Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Lọc theo chủ đề"
        side="bottom"
        footer={
          <div className="flex gap-3">
            <Button variant="outline" size="lg" className="flex-1" onClick={() => { onChange(''); setOpen(false) }}>
              Xoá lọc
            </Button>
            <Button size="lg" className="flex-[2]" onClick={() => setOpen(false)}>
              Áp dụng
            </Button>
          </div>
        }
      >
        <ul>
          {tags.map((t) => (
            <li key={t.id}>
              <label className="flex h-12 cursor-pointer items-center gap-3 text-body-lg">
                <input
                  type="radio"
                  name="tag-filter"
                  checked={value === t.id}
                  onChange={() => onChange(t.id)}
                  className="size-5 accent-primary-700"
                />
                {t.name}
              </label>
            </li>
          ))}
        </ul>
      </Drawer>
    </>
  )
}

// ---------- WF-FEED-01 ----------
export function FeedPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const selectedTag = (params.get('tag') ?? '').trim()

  const questionsQuery = useInfiniteQuestions(selectedTag || undefined)
  const tagsQuery = useTags({ page: 1, size: LIMITS.pageSize }, Boolean(selectedTag))
  const selectedTagObj = tagsQuery.data?.items.find((t) => t.id === selectedTag)
  const items = dedupeById(questionsQuery.data?.pages.flatMap((page) => page.items) ?? [])

  const updateTag = (nextTag: string) => {
    if (nextTag) setParams({ tag: nextTag })
    else setParams({})
  }

  return (
    <BrowseLayout rail={<TagRail basePath="/" />}>
      <SectionTitle
        action={
          <Button className="hidden md:inline-flex" icon={<Plus className="size-4" />} onClick={() => navigate('/questions/new')}>
            Đặt câu hỏi
          </Button>
        }
      >
        Câu hỏi
      </SectionTitle>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value="latest"
          onChange={() => {}}
          items={[{ value: 'latest', label: 'Mới nhất' }]}
          className="border-b-0"
        />
        <TagFilter value={selectedTag} onChange={updateTag} />
      </div>

      {selectedTag && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-primary-200 bg-primary-50 px-3 py-2 text-body-md">
          <span className="text-neutral-700">Đang lọc theo chủ đề:</span>
          {selectedTagObj ? (
            <TagChip tag={{ id: selectedTagObj.id, name: selectedTagObj.name }} asLink={false} />
          ) : (
            <TagChip tagId={selectedTag} asLink={false} />
          )}
          <Button variant="ghost" size="sm" icon={<X className="size-4" />} onClick={() => updateTag('')}>
            Bỏ lọc
          </Button>
        </div>
      )}

      <div className="space-y-3 md:space-y-4" key={selectedTag} aria-live="polite">
        {questionsQuery.isLoading ? (
          <SkeletonList />
        ) : questionsQuery.isError && items.length === 0 ? (
          <ErrorBanner
            message={questionsQuery.error.message || 'Không tải được danh sách câu hỏi.'}
            onRetry={() => void questionsQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<FileQuestion />}
            title={selectedTag ? 'Chưa có câu hỏi phù hợp' : 'Chưa có câu hỏi nào'}
            description={selectedTag ? 'Chưa có câu hỏi thuộc chủ đề này.' : 'Hãy là người đầu tiên đặt câu hỏi.'}
            action={
              <div className="flex flex-wrap justify-center gap-3">
                {selectedTag && (
                  <Button variant="outline" onClick={() => updateTag('')}>
                    Bỏ lọc
                  </Button>
                )}
                <Button onClick={() => navigate('/questions/new')}>Đặt câu hỏi</Button>
              </div>
            }
          />
        ) : (
          <>
            {items.map((item) => (
              <QuestionCard key={item.id} item={item} />
            ))}
            <InfiniteScrollSentinel
              hasMore={Boolean(questionsQuery.hasNextPage)}
              loading={questionsQuery.isFetchingNextPage}
              hasError={questionsQuery.isFetchNextPageError}
              onLoadMore={() => void questionsQuery.fetchNextPage()}
              onRetry={() => void questionsQuery.fetchNextPage()}
            />
          </>
        )}
      </div>
    </BrowseLayout>
  )
}

// ---------- WF-FEED-02 ----------
export function ArticlesFeedPage() {
  const me = useCurrentUser()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const selectedTag = (params.get('tag') ?? '').trim()

  const articlesQuery = useInfiniteArticles(selectedTag || undefined)
  const tagsQuery = useTags({ page: 1, size: LIMITS.pageSize }, Boolean(selectedTag))
  const selectedTagObj = tagsQuery.data?.items.find((t) => t.id === selectedTag)
  const items = dedupeById(articlesQuery.data?.pages.flatMap((page) => page.items) ?? [])
  const doctor = me?.role === 'VERIFIED_DOCTOR'

  const updateTag = (nextTag: string) => {
    if (nextTag) setParams({ tag: nextTag })
    else setParams({})
  }

  return (
    <BrowseLayout rail={<TagRail basePath="/articles" />}>
      <SectionTitle
        action={
          doctor && (
            <Button variant="secondary" className="hidden md:inline-flex" icon={<PenLine className="size-4" />} onClick={() => navigate('/articles/new')}>
              Viết bài
            </Button>
          )
        }
      >
        Bài viết chuyên môn
      </SectionTitle>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-md text-neutral-700">Do bác sĩ đã xác minh biên soạn</p>
        <TagFilter value={selectedTag} onChange={updateTag} />
      </div>

      {selectedTag && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-primary-200 bg-primary-50 px-3 py-2 text-body-md">
          <span className="text-neutral-700">Đang lọc theo chủ đề:</span>
          {selectedTagObj ? (
            <TagChip tag={{ id: selectedTagObj.id, name: selectedTagObj.name }} asLink={false} />
          ) : (
            <TagChip tagId={selectedTag} asLink={false} />
          )}
          <Button variant="ghost" size="sm" icon={<X className="size-4" />} onClick={() => updateTag('')}>
            Bỏ lọc
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6" key={selectedTag} aria-live="polite">
        {articlesQuery.isLoading ? (
          <div className="col-span-full"><SkeletonList /></div>
        ) : articlesQuery.isError && items.length === 0 ? (
          <div className="col-span-full">
            <ErrorBanner
              message={articlesQuery.error.message || 'Không tải được danh sách bài viết.'}
              onRetry={() => void articlesQuery.refetch()}
            />
          </div>
        ) : items.length === 0 ? (
          <div className="col-span-full">
            <EmptyState
              icon={<FileQuestion />}
              title="Chưa có bài viết nào"
              description={selectedTag ? 'Chưa có bài viết thuộc chủ đề này.' : 'Chưa có bài viết chuyên môn nào được xuất bản.'}
              action={
                <div className="flex flex-wrap justify-center gap-3">
                  {selectedTag && <Button variant="outline" onClick={() => updateTag('')}>Bỏ lọc</Button>}
                  {doctor && <Button variant="secondary" onClick={() => navigate('/articles/new')}>Viết bài</Button>}
                </div>
              }
            />
          </div>
        ) : (
          <>
            {items.map((item) => (
              <ArticleCard key={item.id} item={item} />
            ))}
            <InfiniteScrollSentinel
              hasMore={Boolean(articlesQuery.hasNextPage)}
              loading={articlesQuery.isFetchingNextPage}
              hasError={articlesQuery.isFetchNextPageError}
              onLoadMore={() => void articlesQuery.fetchNextPage()}
              onRetry={() => void articlesQuery.fetchNextPage()}
            />
          </>
        )}
      </div>
    </BrowseLayout>
  )
}

// ---------- WF-SEARCH-01 ----------
function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>
  const i = text.toLowerCase().indexOf(q.toLowerCase())
  if (i < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-primary-100 text-neutral-900">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  )
}

const ALL_SEARCH_WINDOW = 100
type SearchCategory = NonNullable<GlobalSearchParams['category']>
const SEARCH_CATEGORIES: Array<[SearchCategory, string]> = [
  ['ALL', 'Tất cả'],
  ['ARTICLES', 'Bài viết'],
  ['QUESTIONS', 'Câu hỏi'],
  ['DOCTORS', 'Bác sĩ'],
  ['USERS', 'Người dùng'],
  ['TAGS', 'Chủ đề'],
]

function SearchResultCard({ item, q }: { item: GlobalSearchItem; q: string }) {
  if (item.resultType === 'QUESTION' || item.resultType === 'ARTICLE') {
    const isArticle = item.resultType === 'ARTICLE'
    return (
      <Card className="relative transition-shadow duration-150 hover:shadow-md">
        <Badge tone={isArticle ? 'success' : 'info'}>{isArticle ? 'Bài viết' : 'Câu hỏi'}</Badge>
        <h3 className="mt-2 text-h4">
          <Link to={`/${isArticle ? 'articles' : 'questions'}/${item.id}`} className="after:absolute after:inset-0 hover:text-primary-600">
            <Highlight text={item.title ?? ''} q={q} />
          </Link>
        </h3>
        {item.excerpt && (
          <p className="mt-1 line-clamp-2 text-body-md text-neutral-700">
            <Highlight text={item.excerpt} q={q} />
          </p>
        )}
        <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-2">
          {item.author && item.createdAt && <AuthorLine author={item.author} date={item.createdAt} />}
          {item.tags && item.tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {item.tags.map((t) => <TagChip key={t.id} tag={t} />)}
            </div>
          )}
        </div>
      </Card>
    )
  }

  if (item.resultType === 'DOCTOR' || item.resultType === 'USER') {
    const isDoctor = item.resultType === 'DOCTOR'
    // Bác sĩ đang hiện hồ sơ cũng nằm trong USERS (verifiedDoctor = true): dẫn tới hồ sơ bác sĩ theo id.
    const suspended = Boolean(item.suspended)
    const profilePath = !suspended && (isDoctor || item.verifiedDoctor) ? `/doctor/${item.id}` : `/users/${item.id}`
    // USER bị tạm khoá: chỉ hiện "Tạm khoá", không huy hiệu bác sĩ (hợp đồng 02-search).
    const authorShape = item.username && !suspended
      ? {
          id: item.id,
          username: item.username,
          displayName: item.displayName ?? item.username,
          avatarUrl: item.avatarUrl ?? null,
          verifiedDoctor: Boolean(item.verifiedDoctor),
        }
      : null
    return (
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={isDoctor ? 'success' : 'neutral'}>{isDoctor ? 'Bác sĩ' : 'Người dùng'}</Badge>
          {item.suspended && <Badge tone="danger">Tạm khoá</Badge>}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Avatar name={item.displayName ?? item.username ?? '?'} src={item.avatarUrl} size={48} ring={Boolean(item.verifiedDoctor)} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {item.username ? (
                <Link to={profilePath} className="truncate text-body-md font-semibold text-neutral-900 hover:underline">
                  <Highlight text={item.displayName ?? item.username} q={q} />
                </Link>
              ) : (
                <span className="truncate text-body-md font-semibold text-neutral-900">{item.displayName}</span>
              )}
              {authorShape && <DoctorBadge author={authorShape} specialty={item.specialty} />}
            </div>
            {item.username && <p className="text-caption text-neutral-500">@{item.username}</p>}
            {item.specialty && <p className="mt-1 text-body-md text-neutral-700">Chuyên khoa: {item.specialty}</p>}
          </div>
        </div>
      </Card>
    )
  }

  return (
    <Card>
      <Badge>Chủ đề</Badge>
      <div className="mt-3">
        <TagChip tag={{ id: item.id, name: item.tagName ?? '' }} />
      </div>
    </Card>
  )
}

export function SearchPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const urlQ = (params.get('q') ?? '').trim()
  const rawCategory = params.get('category') ?? 'ALL'
  const category: SearchCategory = SEARCH_CATEGORIES.some(([c]) => c === rawCategory)
    ? (rawCategory as SearchCategory)
    : 'ALL'
  const parsedPage = Number(params.get('page') ?? '1')
  const page = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1

  const [input, setInput] = useState(urlQ)
  const [prevUrlQ, setPrevUrlQ] = useState(urlQ)
  if (urlQ !== prevUrlQ) {
    setPrevUrlQ(urlQ)
    setInput(urlQ)
  }

  // Debounce 300ms khi gõ vào ô tìm kiếm (WF-SEARCH-01 & Issue #9).
  const debouncedInput = useDebouncedValue(input.trim(), 300)
  useEffect(() => {
    // Bỏ qua giá trị debounce cũ (vd. vừa Enter/submit từ header) để không xoá q vừa đặt.
    if (debouncedInput === urlQ || debouncedInput !== input.trim()) return
    const next = new URLSearchParams()
    if (debouncedInput) {
      next.set('q', debouncedInput)
      if (category !== 'ALL') next.set('category', category)
    }
    setParams(next, { replace: true })
  }, [debouncedInput, input, urlQ, category, setParams])

  const tagsQuery = useTags({ page: 1, size: LIMITS.pageSize }, !urlQ)
  const searchQuery = useGlobalSearch({ q: urlQ, category, page, size: LIMITS.pageSize })
  // `ALL` chỉ xử lý 100 kết quả đầu (contract 02, mục 1.3); trang vượt cửa sổ trả items rỗng dù totalPages lớn hơn.
  const totalPages = searchQuery.data?.totalPages ?? 0
  const pageCount = category === 'ALL' ? Math.min(totalPages, Math.ceil(ALL_SEARCH_WINDOW / LIMITS.pageSize)) : totalPages
  const windowCapped = category === 'ALL' && totalPages > pageCount

  const updateSearchParams = (nextQ: string, nextCategory: SearchCategory, nextPage = 1) => {
    const next = new URLSearchParams()
    const trimmed = nextQ.trim()
    if (trimmed) {
      next.set('q', trimmed)
      if (nextCategory !== 'ALL') next.set('category', nextCategory)
      if (nextPage > 1) next.set('page', String(nextPage))
    }
    setParams(next)
  }

  const results = searchQuery.data?.items ?? []

  return (
    <BrowseLayout>
      <div className="max-w-[845px]">
        <form
          role="search"
          className="flex gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            updateSearchParams(input, category, 1)
          }}
        >
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoFocus={!urlQ}
            aria-label="Tìm thông tin sức khoẻ"
            placeholder="Tìm thông tin sức khoẻ…"
            className="h-12 min-w-0 flex-1 rounded-md border border-neutral-500 bg-white px-3 text-body-lg placeholder:text-neutral-500 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/15 focus:outline-none"
          />
          <Button type="submit" size="lg">Tìm</Button>
        </form>

        {!urlQ ? (
          <div className="mt-6">
            <p className="text-body-md text-neutral-700">Gợi ý chủ đề:</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {(tagsQuery.data?.items ?? []).map((t) => (
                <li key={t.id}>
                  <TagChip tag={{ id: t.id, name: t.name }} />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            <h1 className="mt-6 text-h2 text-primary-900">Kết quả cho: “{urlQ}”</h1>
            <Tabs
              className="mt-4"
              value={category}
              onChange={(nextCat) => updateSearchParams(urlQ, nextCat, 1)}
              items={SEARCH_CATEGORIES.map(([value, label]) => ({ value, label }))}
            />
            <div className="mt-4 space-y-3 md:space-y-4" aria-live="polite">
              {searchQuery.isLoading ? (
                <SkeletonList />
              ) : searchQuery.isError ? (
                <ErrorBanner
                  message={searchQuery.error.message || 'Không thể tìm kiếm lúc này.'}
                  onRetry={() => void searchQuery.refetch()}
                />
              ) : results.length === 0 ? (
                <EmptyState
                  icon={<SearchX />}
                  title="Không tìm thấy kết quả"
                  description="Thử từ khoá khác hoặc duyệt theo chủ đề."
                  action={
                    <div className="flex flex-wrap justify-center gap-3">
                      {page > 1 && (
                        <Button variant="outline" onClick={() => updateSearchParams(urlQ, category, 1)}>
                          Trở về trang đầu
                        </Button>
                      )}
                      <Button variant="outline" onClick={() => navigate('/tags')}>Xem chủ đề</Button>
                    </div>
                  }
                />
              ) : (
                <>
                  {results.map((item) => (
                    <SearchResultCard key={`${item.resultType}-${item.id}`} item={item} q={urlQ} />
                  ))}
                  {searchQuery.data && pageCount > 1 && (
                    <Pagination
                      page={searchQuery.data.page}
                      pageCount={pageCount}
                      onChange={(nextPage) => updateSearchParams(urlQ, category, nextPage)}
                      summary={`${searchQuery.data.totalItems} kết quả`}
                    />
                  )}
                  {windowCapped && (
                    <p className="text-center text-caption text-neutral-500">
                      Chỉ hiển thị {ALL_SEARCH_WINDOW} kết quả đầu của mục Tất cả. Chọn một danh mục để xem thêm.
                    </p>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </BrowseLayout>
  )
}

// ---------- WF-TAGS-01 ----------
export function TagsPage() {
  const [params, setParams] = useSearchParams()
  const selected = (params.get('tag') ?? '').trim()
  const [tagPage, setTagPage] = useState(1)
  const [contentType, setContentType] = useState<'ALL' | 'QUESTION' | 'ARTICLE'>('ALL')

  const tagsQuery = useTags({ page: tagPage, size: LIMITS.pageSize })
  const isAdmin = useCurrentUser()?.role === 'ADMIN'
  const tagContentsQuery = useInfiniteTagContents(isAdmin ? '' : selected, contentType) // ADMIN nhận 403 ở /tags/{id}/contents

  const tags = tagsQuery.data?.items ?? []
  const selectedTagInfo = tagContentsQuery.data?.pages[0]?.tag ?? tags.find((t) => t.id === selected)
  const contents = dedupeById(tagContentsQuery.data?.pages.flatMap((p) => p.items) ?? [])

  return (
    <BrowseLayout>
      <SectionTitle>Khám phá chủ đề</SectionTitle>
      {tagsQuery.isLoading ? (
        <SkeletonList count={2} />
      ) : tagsQuery.isError ? (
        <ErrorBanner
          message={tagsQuery.error.message || 'Không tải được danh mục chủ đề.'}
          onRetry={() => void tagsQuery.refetch()}
        />
      ) : tags.length === 0 ? (
        <EmptyState icon={<Hash />} title="Chưa có chủ đề" description="Danh mục chủ đề hiện đang trống." />
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            {tags.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  aria-pressed={selected === t.id}
                  onClick={() => setParams(selected === t.id ? {} : { tag: t.id })}
                  className={cn(
                    'flex min-h-20 w-full flex-col items-start gap-1 rounded-lg border p-4 text-left transition-shadow duration-150 hover:shadow-md',
                    selected === t.id ? 'border-primary-700 bg-primary-50' : 'border-neutral-200 bg-white',
                  )}
                >
                  <span className="flex items-center gap-2 text-body-md font-semibold text-neutral-900">
                    <Hash className="size-5 text-teal-600" aria-hidden />{t.name}
                  </span>
                  <span className="text-caption text-neutral-700">{t.contentCount} thảo luận</span>
                </button>
              </li>
            ))}
          </ul>
          {tagsQuery.data && tagsQuery.data.totalPages > 1 && (
            <div className="mt-4">
              <Pagination
                page={tagsQuery.data.page}
                pageCount={tagsQuery.data.totalPages}
                onChange={setTagPage}
                summary={`${tagsQuery.data.totalItems} chủ đề`}
              />
            </div>
          )}
        </>
      )}

      {selected && (
        <div className="mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-h3">Chủ đề đang chọn:</h2>
              {selectedTagInfo && <TagChip tag={selectedTagInfo} asLink={false} />}
              <Button variant="ghost" size="sm" icon={<X className="size-4" />} onClick={() => setParams({})}>
                Bỏ chọn
              </Button>
            </div>
            <div className="flex flex-wrap gap-3 text-body-md font-semibold">
              <Link to={`/?tag=${selected}`} className="text-primary-600 underline">Lọc trên Feed Câu hỏi</Link>
              <Link to={`/articles?tag=${selected}`} className="text-teal-700 underline">Lọc trên Bài viết</Link>
            </div>
          </div>

          <Tabs
            className="mb-4"
            value={contentType}
            onChange={setContentType}
            items={[
              { value: 'ALL', label: 'Tất cả' },
              { value: 'QUESTION', label: 'Câu hỏi' },
              { value: 'ARTICLE', label: 'Bài viết' },
            ]}
          />

          <div className="space-y-3 md:space-y-4" key={`${selected}:${contentType}`} aria-live="polite">
            {tagContentsQuery.isLoading ? (
              <SkeletonList />
            ) : tagContentsQuery.isError && contents.length === 0 ? (
              <ErrorBanner
                message={tagContentsQuery.error.message || 'Không tải được nội dung theo chủ đề.'}
                onRetry={() => void tagContentsQuery.refetch()}
              />
            ) : contents.length === 0 ? (
              <EmptyState icon={<FileQuestion />} title="Chưa có nội dung" description="Chủ đề này chưa có câu hỏi hay bài viết nào." />
            ) : (
              <>
                {contents.map((item) => (
                  <PostCard key={item.id} tagItem={item} />
                ))}
                <InfiniteScrollSentinel
                  hasMore={Boolean(tagContentsQuery.hasNextPage)}
                  loading={tagContentsQuery.isFetchingNextPage}
                  hasError={tagContentsQuery.isFetchNextPageError}
                  onLoadMore={() => void tagContentsQuery.fetchNextPage()}
                  onRetry={() => void tagContentsQuery.fetchNextPage()}
                />
              </>
            )}
          </div>
        </div>
      )}
    </BrowseLayout>
  )
}
