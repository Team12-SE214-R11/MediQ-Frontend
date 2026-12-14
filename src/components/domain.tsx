import {
  ArrowBigDown,
  ArrowBigUp,
  Bookmark,
  BookmarkCheck,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Flag,
  History,
  ImagePlus,
  Info,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Stethoscope,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import { Link, useNavigate } from 'react-router'
import remarkGfm from 'remark-gfm'
import type {
  ArticleFeedItem,
  AuthorSummary,
  ImageInfo,
  QuestionFeedItem,
  TagContentItem,
  TagSummary,
  VoteResult,
  VoteState,
} from '../api/client'
import { type DiffLine, diffImagesById, diffLines } from '../features/posts/revision-diff'
import { ReportModal } from '../features/reports/ReportModal'
import { type LegacyOrApiReportTargetType, normalizeReportTargetType } from '../features/reports/report-utils'
import { useDeleteArticle } from '../hooks/useArticles'
import { useDeleteQuestion } from '../hooks/useQuestions'
import { useDebouncedValue } from '../hooks/useSearch'
import { computeNextVote, useRevisions, useToggleBookmark, useVoteArticle, useVoteComment } from '../hooks/useSocialInteractions'
import { useTags } from '../hooks/useTags'
import { useBookmarkStatus } from '../hooks/use-bookmarks'
import { useAuthStore } from '../store/auth'
import { apiClient } from '../lib/api-client'
import { mapImageUploadError, useUploadImage } from '../hooks/useUploadImage'
import { LIMITS, cn, excerpt, formatDateTime, maskLicense, readingMinutes, timeAgo, uid } from '../lib/utils'
import {
  DELETED_NAME,
  accountById,
  activeComments,
  api,
  call,
  displayNameOf,
  doctorProfileOf,
  hasDoctorAnswer,
  isBookmarked,
  isVerifiedDoctor,
  myVote,
  scoreOf,
  useCurrentUser,
  useDb,
} from '../mock/store'
import type { Account, Post, PostKind } from '../types'
import {
  Avatar,
  Badge,
  Button,
  ErrorBanner,
  IconButton,
  Modal,
  Pagination,
  SkeletonList,
  Textarea,
  type Tone,
  toast,
  useAction,
} from './ui'

const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpe?g|webp|gif|svg\+xml)(?:;charset=[^;,]+)?(?:;base64|,)/i

function safeMarkdownUrl(url: string, key: string): string {
  if (key === 'src') {
    const trimmed = url.trim()
    if (trimmed.startsWith('blob:') || SAFE_DATA_IMAGE_RE.test(trimmed)) return trimmed
  }
  return defaultUrlTransform(url)
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-mediq text-body-lg">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeMarkdownUrl}
        components={{
          table: ({ children: tableChildren, ...props }) => (
            <div className="overflow-x-auto">
              <table {...props}>{tableChildren}</table>
            </div>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}

export function Disclaimer() {
  return (
    <aside className="flex gap-3 rounded-md border border-primary-200 bg-primary-50 p-3 text-body-md text-neutral-700 md:p-4" role="note">
      <Info className="mt-0.5 size-5 shrink-0 text-primary-500" aria-hidden />
      <p>
        Thông tin tư vấn trên MediQ chỉ mang tính chất tham khảo, không thay thế cho việc thăm khám, chẩn đoán và phác đồ điều trị trực tiếp tại
        các cơ sở y tế chuyên khoa. Trong tình huống cấp cứu khẩn cấp, vui lòng gọi 115 hoặc đến ngay bệnh viện gần nhất.
      </p>
    </aside>
  )
}

// ---------- Doctor badge ----------
const BADGE_SIZE = { sm: 'h-5 px-1.5 text-caption gap-1', md: 'h-6 px-2 text-body-md gap-1', lg: 'h-8 px-3 text-h4 gap-2' }
const BADGE_ICON = { sm: 'size-3', md: 'size-3.5', lg: 'size-[18px]' }

/** Chạm / bấm mở tóm tắt chứng chỉ (không phụ thuộc hover để dùng được trên mobile). */
export function DoctorBadge({
  account,
  author,
  specialty,
  size = 'sm',
}: {
  account?: Account
  author?: AuthorSummary
  specialty?: string | null
  size?: 'sm' | 'md' | 'lg'
}) {
  const db = useDb()
  const [open, setOpen] = useState(false)
  // BR-05: chỉ hiển thị huy hiệu từ cờ verifiedDoctor của API hoặc role hợp lệ.
  const verified = author ? author.verifiedDoctor === true && author.displayName !== DELETED_NAME : isVerifiedDoctor(account)
  if (!verified) return null
  const displayName = author?.displayName ?? account!.displayName
  const userId = author?.id ?? account!.id
  const profile = !author && account ? doctorProfileOf(db, account.id) : undefined
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOpen(true)
        }}
        aria-haspopup="dialog"
        aria-label={`${displayName}. Bác sĩ đã xác minh chuyên môn. Nhấn để xem thông tin hành nghề.`}
        className={cn(
          'touch-target inline-flex shrink-0 items-center rounded-full border border-badge-cyan bg-badge-cyan-light font-medium whitespace-nowrap text-badge-cyan-dark transition-colors duration-150 hover:bg-primary-100',
          BADGE_SIZE[size],
        )}
      >
        <ShieldCheck className={BADGE_ICON[size]} aria-hidden />
        <span>Bác sĩ xác minh</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Thông tin hành nghề đã xác minh" size="sm">
        <div className="rounded-md bg-badge-gold-light p-4 text-body-md text-badge-gold-dark">
          <p className="text-body-lg font-semibold">{displayName}</p>
          {specialty && <p className="mt-2"><span className="font-medium">Chuyên khoa: </span>{specialty}</p>}
          {profile && (
            <dl className="mt-2 space-y-1">
              <div><dt className="inline font-medium">Chức danh: </dt><dd className="inline">{profile.title}</dd></div>
              <div><dt className="inline font-medium">Chuyên khoa: </dt><dd className="inline">{profile.specialty}</dd></div>
              <div><dt className="inline font-medium">Nơi công tác: </dt><dd className="inline">{profile.workplace}</dd></div>
              <div><dt className="inline font-medium">Số giấy phép: </dt><dd className="inline font-mono">{maskLicense(profile.license)}</dd></div>
            </dl>
          )}
          <p className="mt-3">Chứng chỉ hành nghề đã được Ban Quản trị MediQ thẩm định.</p>
        </div>
        {userId && (
          <Link to={`/doctor/${userId}`} className="mt-4 inline-block text-body-md font-semibold text-primary-500 underline" onClick={() => setOpen(false)}>
            Xem hồ sơ bác sĩ
          </Link>
        )}
      </Modal>
    </>
  )
}

export function AuthorLine({
  account,
  author,
  date,
  edited,
  size = 36,
}: {
  account?: Account
  author?: AuthorSummary | null
  date: string
  edited?: boolean
  size?: number
}) {
  const deleted = author !== undefined ? !author || author.displayName === DELETED_NAME : !account || account.status === 'DELETED'
  const doctor = !deleted && (author ? author.verifiedDoctor === true : isVerifiedDoctor(account))
  const displayName = deleted ? DELETED_NAME : (author?.displayName ?? displayNameOf(account))
  const avatarSrc = deleted ? null : (author ? author.avatarUrl : account?.avatar)
  const username = deleted ? undefined : (author?.username ?? account?.username)
  const userId = author?.id ?? account?.id
  const name = <span className="truncate text-body-md font-semibold text-neutral-900">{displayName}</span>
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={displayName} src={avatarSrc} size={size} ring={doctor} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {deleted || !username ? (
            name
          ) : (
            <Link to={doctor ? `/doctor/${userId}` : `/users/${username}`} className="min-w-0 truncate hover:underline">
              {name}
            </Link>
          )}
          <DoctorBadge account={account} author={author ?? undefined} />
        </div>
        <p className="text-caption text-neutral-500">
          <time dateTime={date} title={formatDateTime(date)}>{timeAgo(date)}</time>
          {edited && ' · Đã chỉnh sửa'}
        </p>
      </div>
    </div>
  )
}

// ---------- Tags ----------
export function TagChip({
  tag: tagProp,
  tagId,
  onRemove,
  asLink = true,
  to,
}: {
  tag?: TagSummary & { deleted?: boolean }
  tagId?: string
  onRemove?: () => void
  asLink?: boolean
  to?: string
}) {
  const db = useDb()
  const tagsQuery = useTags({ page: 1, size: LIMITS.pageSize }, !tagProp && Boolean(tagId))
  const resolved =
    tagProp ??
    tagsQuery.data?.items.find((t) => t.id === tagId) ??
    db.tags.find((t) => t.id === tagId)
  if (!resolved) return null
  const isDeleted = 'deleted' in resolved && Boolean(resolved.deleted)
  const body = (
    <span className="touch-target inline-flex h-8 items-center gap-1 rounded-full bg-teal-100 px-3 text-body-md font-semibold whitespace-nowrap text-teal-800">
      #{resolved.name}
      {isDeleted && <span className="font-normal">(đã xoá)</span>}
      {onRemove && (
        <button
          type="button"
          aria-label={`Bỏ thẻ ${resolved.name}`}
          onClick={onRemove}
          className="touch-target -mr-1 inline-flex size-6 items-center justify-center rounded-full hover:bg-teal-50"
        >
          <X className="size-4" />
        </button>
      )}
    </span>
  )
  return asLink && !onRemove ? <Link to={to ?? `/tags?tag=${resolved.id}`}>{body}</Link> : body
}

export function TagPicker({
  value,
  onChange,
  selectedTags = [],
  maxTags = 5,
  error,
}: {
  value: string[]
  onChange: (v: string[]) => void
  selectedTags?: TagSummary[]
  maxTags?: number
  error?: string | null
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [knownTags, setKnownTags] = useState<TagSummary[]>(selectedTags)
  const debouncedQuery = useDebouncedValue(query, 250)
  const tagsQuery = useTags({ q: debouncedQuery || undefined, page: 1, size: LIMITS.pageSize })
  const allTags = tagsQuery.data?.items ?? []

  const tagMap = new Map<string, TagSummary>()
  for (const t of selectedTags) tagMap.set(t.id, t)
  for (const t of knownTags) tagMap.set(t.id, t)
  for (const t of allTags) tagMap.set(t.id, { id: t.id, name: t.name })

  const atLimit = value.length >= maxTags
  const filtered = allTags.filter((t) => !value.includes(t.id))

  const handleSelect = (tag: TagSummary) => {
    if (atLimit || value.includes(tag.id)) return
    setKnownTags((prev) => (prev.some((x) => x.id === tag.id) ? prev : [...prev, { id: tag.id, name: tag.name }]))
    onChange([...value, tag.id])
    setQuery('')
  }

  return (
    <div>
      <p className="mb-2 text-body-md font-medium text-neutral-900">
        Chuyên khoa <span className="text-danger-600" aria-hidden>*</span>
      </p>
      {value.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-x-2 gap-y-3">
          {value.map((id) => (
            <TagChip
              key={id}
              tagId={id}
              tag={tagMap.get(id)}
              onRemove={() => onChange(value.filter((v) => v !== id))}
            />
          ))}
        </div>
      )}
      <div className="relative">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          disabled={atLimit}
          placeholder={atLimit ? `Đã đạt giới hạn tối đa ${maxTags} thẻ` : 'Gõ để lọc thẻ chuyên khoa…'}
          aria-label="Lọc thẻ chuyên khoa"
          className={cn(
            'h-12 w-full rounded-md border bg-white px-3 text-body-lg placeholder:text-neutral-500 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/15 focus:outline-none disabled:bg-neutral-100 disabled:text-neutral-500 md:h-11 md:text-body-md',
            error ? 'border-danger-600' : 'border-neutral-500',
          )}
        />
        {open && !atLimit && (
          <ul className="absolute z-[500] mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-neutral-200 bg-white py-1 shadow-md" role="listbox">
            {tagsQuery.isLoading && <li className="px-3 py-3 text-body-md text-neutral-700">Đang tải thẻ chuyên khoa…</li>}
            {tagsQuery.isError && <li className="px-3 py-3 text-body-md text-danger-700">Không tải được danh mục thẻ. Vui lòng thử lại.</li>}
            {!tagsQuery.isLoading && !tagsQuery.isError && filtered.length === 0 && (
              <li className="px-3 py-3 text-body-md text-neutral-700">Không có thẻ phù hợp. Thẻ do Quản trị viên tạo.</li>
            )}
            {filtered.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="flex h-12 w-full items-center px-3 text-left text-body-md hover:bg-primary-50"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect({ id: t.id, name: t.name })}
                >
                  #{t.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className={cn('mt-1 text-caption', error ? 'text-danger-700' : 'text-neutral-500')} role={error ? 'alert' : undefined}>
        {error ?? `Đã chọn ${value.length}/${maxTags} thẻ. Cần chọn từ 1 đến ${maxTags} thẻ chuyên khoa.`}
      </p>
    </div>
  )
}

// ---------- Vote / Bookmark ----------
/** Chỉ dùng cho Article và Comment (BR-18). Admin và khách không tương tác được. */
export function VoteControl({
  targetType,
  targetId,
  score: scoreProp,
  myVote: myVoteProp,
  upvoteCount = 0,
  downvoteCount = 0,
  rootType,
  rootId,
  onVoteChange,
}: {
  targetType: 'article' | 'comment'
  targetId: string
  score?: number
  myVote?: VoteState
  upvoteCount?: number
  downvoteCount?: number
  rootType?: 'QUESTION' | 'ARTICLE'
  rootId?: string
  onVoteChange?: (result: VoteResult) => void
}) {
  const db = useDb()
  const me = useCurrentUser()
  const voteArticle = useVoteArticle(targetId)
  const voteComment = useVoteComment()
  const [optimistic, setOptimistic] = useState<{ score: number; myVote: VoteState } | null>(null)

  const disabled = !me || me.role === 'ADMIN'
  const isApiMode = myVoteProp !== undefined

  const activeScore = isApiMode ? (optimistic?.score ?? scoreProp ?? 0) : scoreOf(db, targetType, targetId).score
  const activeVote: VoteState = isApiMode
    ? (optimistic?.myVote ?? myVoteProp)
    : (() => {
        const legacy = myVote(db, me, targetType, targetId)
        return legacy === 1 ? 'UPVOTE' : legacy === -1 ? 'DOWNVOTE' : 'NONE'
      })()

  const handleVote = (clicked: 'UPVOTE' | 'DOWNVOTE') => {
    if (!isApiMode) {
      try {
        api.vote(targetType, targetId, clicked === 'UPVOTE' ? 1 : -1)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Không thể bình chọn.')
      }
      return
    }
    const baseScore = optimistic?.score ?? scoreProp ?? 0
    const baseVote = optimistic?.myVote ?? myVoteProp ?? 'NONE'
    const next = computeNextVote(baseVote, baseScore, upvoteCount, downvoteCount, clicked)
    // Phản hồi lạc quan tức thì trước khi request hoàn tất; tự hoàn tác trong onError/onSettled.
    setOptimistic({ score: next.score, myVote: next.nextState })
    if (targetType === 'article') {
      voteArticle.mutate(
        { clicked, currentVote: baseVote, currentScore: baseScore, currentUp: upvoteCount, currentDown: downvoteCount },
        {
          onSuccess: (result) => onVoteChange?.(result),
          onSettled: () => setOptimistic(null),
        },
      )
    } else {
      voteComment.mutate(
        {
          commentId: targetId,
          clicked,
          currentVote: baseVote,
          currentScore: baseScore,
          currentUp: upvoteCount,
          currentDown: downvoteCount,
          rootType,
          rootId,
        },
        {
          onSuccess: (result) => onVoteChange?.(result),
          onSettled: () => setOptimistic(null),
        },
      )
    }
  }

  return (
    <div className="inline-flex items-center" role="group" aria-label="Bình chọn">
      <button
        type="button"
        disabled={disabled}
        aria-label="Bình chọn hữu ích (Upvote)"
        aria-pressed={activeVote === 'UPVOTE'}
        onClick={() => handleVote('UPVOTE')}
        className={cn(
          'inline-flex size-11 items-center justify-center rounded-md transition-colors duration-150 disabled:text-neutral-400',
          activeVote === 'UPVOTE' ? 'bg-primary-100 text-primary-700' : 'text-neutral-700 hover:bg-neutral-100',
        )}
      >
        <ArrowBigUp className="size-6" fill={activeVote === 'UPVOTE' ? 'currentColor' : 'none'} aria-hidden />
      </button>
      <span
        aria-live="polite"
        aria-atomic="true"
        className={cn(
          'min-w-6 text-center text-body-md font-semibold tabular-nums',
          activeScore > 0 ? 'text-success-700' : activeScore < 0 ? 'text-danger-700' : 'text-neutral-700',
        )}
      >
        {activeScore > 0 ? `+${activeScore}` : activeScore}
        <span className="sr-only"> điểm hữu ích</span>
      </span>
      <button
        type="button"
        disabled={disabled}
        aria-label="Bình chọn không hữu ích (Downvote)"
        aria-pressed={activeVote === 'DOWNVOTE'}
        onClick={() => handleVote('DOWNVOTE')}
        className={cn(
          'inline-flex size-11 items-center justify-center rounded-md transition-colors duration-150 disabled:text-neutral-400',
          activeVote === 'DOWNVOTE' ? 'bg-danger-100 text-danger-700' : 'text-neutral-700 hover:bg-neutral-100',
        )}
      >
        <ArrowBigDown className="size-6" fill={activeVote === 'DOWNVOTE' ? 'currentColor' : 'none'} aria-hidden />
      </button>
    </div>
  )
}

export function BookmarkButton({
  postId,
  targetType,
  bookmarked,
  compact,
}: {
  postId: string
  targetType?: 'QUESTION' | 'ARTICLE'
  bookmarked?: boolean
  compact?: boolean
}) {
  // Dữ liệu prototype chỉ dùng thao tác cục bộ; không gắn hook API vào nhánh này.
  return targetType
    ? <ApiBookmarkButton postId={postId} targetType={targetType} initialBookmarked={bookmarked} compact={compact} />
    : <PrototypeBookmarkButton postId={postId} compact={compact} />
}

function ApiBookmarkButton({ postId, targetType, initialBookmarked, compact }: {
  postId: string
  targetType: 'QUESTION' | 'ARTICLE'
  initialBookmarked?: boolean
  compact?: boolean
}) {
  const viewer = useAuthStore((state) => state.currentUser)
  const authenticated = useAuthStore((state) => state.isAuthenticated)
  const toggleBookmark = useToggleBookmark()
  const { bookmarked: saved, pending } = useBookmarkStatus(targetType, postId, initialBookmarked)
  if (!authenticated || !viewer || viewer.status !== 'ACTIVE' || viewer.role === 'ADMIN') return null
  return <BookmarkControl saved={saved} compact={compact} pending={pending} onToggle={() => {
    toggleBookmark.mutate({ targetType, targetId: postId, bookmarked: !saved })
  }} />
}

function PrototypeBookmarkButton({ postId, compact }: { postId: string; compact?: boolean }) {
  const db = useDb()
  const me = useCurrentUser()
  if (!me || me.role === 'ADMIN') return null
  return <BookmarkControl saved={isBookmarked(db, me, postId)} compact={compact} onToggle={() => {
    try {
      toast.success(api.toggleBookmark(postId) ? 'Đã lưu vào bộ sưu tập' : 'Đã bỏ lưu')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu.')
    }
  }} />
}

function BookmarkControl({ saved, compact, pending = false, onToggle }: {
  saved: boolean
  compact?: boolean
  pending?: boolean
  onToggle: () => void
}) {
  const Icon = saved ? BookmarkCheck : Bookmark
  return (
    <button
      type="button"
      disabled={pending}
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); if (!pending) onToggle() }}
      aria-pressed={saved}
      aria-label={saved ? 'Bỏ lưu' : 'Lưu'}
      className={cn(
        'inline-flex h-11 items-center gap-2 rounded-md px-2 text-body-md font-semibold transition-colors duration-150 hover:bg-neutral-100 disabled:cursor-wait disabled:opacity-60',
        saved ? 'text-badge-gold-dark' : 'text-neutral-700',
      )}
    >
      <Icon className="size-5" aria-hidden />
      {!compact && (saved ? 'Đã lưu' : 'Lưu')}
    </button>
  )
}

// ---------- Cards ----------
/** Menu "⋯" trên thẻ nội dung, tách ReportModal ra ngoài dropdown để không bị unmount khi đóng menu. */
export function CardOverflowMenu({
  targetType,
  targetId,
  authorId,
  targetLabel,
}: {
  targetType: 'QUESTION' | 'ARTICLE'
  targetId: string
  authorId: string
  targetLabel?: string
}) {
  const me = useAuthStore((state) => state.currentUser)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const handleOutside = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [menuOpen])

  if (!isAuthenticated || !me || me.status !== 'ACTIVE' || me.role === 'ADMIN' || me.id === authorId) {
    return null
  }

  return (
    <>
      <div
        ref={containerRef}
        className="relative"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <IconButton
          label="Tuỳ chọn nội dung"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setMenuOpen((prev) => !prev)
          }}
        >
          <MoreHorizontal className="size-5" />
        </IconButton>
        {menuOpen && (
          <ul
            role="menu"
            className="absolute right-0 z-[500] mt-1 w-48 overflow-hidden rounded-md border border-neutral-200 bg-white py-1 shadow-md"
          >
            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-body-md text-neutral-900 hover:bg-neutral-100"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setMenuOpen(false)
                  setReportOpen(true)
                }}
              >
                <Flag className="size-4 text-danger-700" aria-hidden />
                Báo cáo vi phạm
              </button>
            </li>
          </ul>
        )}
      </div>
      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType={targetType}
        targetId={targetId}
        targetLabel={targetLabel}
      />
    </>
  )
}

/** QuestionCard không có cột vote: BR-18 chỉ cho vote Article và Comment. */
export function QuestionCard({ post, item, compact }: { post?: Post; item?: QuestionFeedItem; compact?: boolean }) {
  const db = useDb()
  if (item) {
    return (
      <article className="group relative rounded-lg border border-neutral-200 bg-white p-4 shadow-sm transition-shadow duration-150 focus-within:border-primary-200 hover:border-primary-200 hover:shadow-md md:p-6">
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <AuthorLine author={item.author} date={item.createdAt} edited={item.edited} />
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <BookmarkButton postId={item.id} targetType="QUESTION" bookmarked={item.bookmarked} compact />
            <CardOverflowMenu targetType="QUESTION" targetId={item.id} authorId={item.author.id} targetLabel={item.title} />
          </div>
        </div>
        <h3 className="mt-3 line-clamp-2 break-words text-h4 text-neutral-900 group-hover:text-primary-600">
          <Link to={`/questions/${item.id}`} className="after:absolute after:inset-0">{item.title}</Link>
        </h3>
        {!compact && <p className="mt-2 line-clamp-2 break-words text-body-md text-neutral-700">{item.excerpt}</p>}
        <div className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap gap-2">
            {item.tags.map((t) => <TagChip key={t.id} tag={t} to={`/?tag=${t.id}`} />)}
          </div>
          <p className="flex items-center gap-4 text-caption text-neutral-700">
            {item.thumbnailUrl && (
              <span className="inline-flex items-center gap-1"><Camera className="size-4" aria-hidden />Có ảnh</span>
            )}
            <span className="inline-flex items-center gap-1"><MessageSquare className="size-4" aria-hidden />{item.commentCount} bình luận</span>
          </p>
        </div>
      </article>
    )
  }
  if (!post) return null
  const author = accountById(db, post.authorId)
  const count = activeComments(db, post.id).length
  const answered = hasDoctorAnswer(db, post.id)
  return (
    <article className={cn('group relative rounded-lg border border-neutral-200 bg-white p-4 shadow-sm transition-shadow duration-150 focus-within:border-primary-200 hover:border-primary-200 hover:shadow-md md:p-6', answered && 'border-l-4 border-l-teal-600')}>
      <div className="relative z-10 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <AuthorLine account={author} date={post.createdAt} edited={!!post.editedAt} />
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <BookmarkButton postId={post.id} compact />
          <CardOverflowMenu targetType="QUESTION" targetId={post.id} authorId={post.authorId} targetLabel={post.title} />
        </div>
      </div>
      {answered && (
        <p className="mt-3">
          <Badge tone="success" icon={<Stethoscope className="size-3.5" aria-hidden />}>Bác sĩ đã trả lời</Badge>
        </p>
      )}
      <h3 className="mt-3 line-clamp-2 break-words text-h4 text-neutral-900 group-hover:text-primary-600">
        <Link to={`/questions/${post.id}`} className="after:absolute after:inset-0">{post.title}</Link>
      </h3>
      {!compact && <p className="mt-2 line-clamp-2 break-words text-body-md text-neutral-700">{excerpt(post.body)}</p>}
      <div className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap gap-2">
          {post.tagIds.map((id) => <TagChip key={id} tagId={id} />)}
        </div>
        <p className="flex items-center gap-4 text-caption text-neutral-700">
          {post.images.length > 0 && <span className="inline-flex items-center gap-1"><Camera className="size-4" aria-hidden />{post.images.length} ảnh</span>}
          <span className="inline-flex items-center gap-1"><MessageSquare className="size-4" aria-hidden />{count} bình luận</span>
        </p>
      </div>
    </article>
  )
}

export function ArticleCard({ post, item, row }: { post?: Post; item?: ArticleFeedItem; row?: boolean }) {
  const db = useDb()
  if (item) {
    return (
      <article className={cn('group relative overflow-hidden rounded-lg border border-neutral-200 bg-teal-50 shadow-sm transition-shadow duration-150 hover:shadow-md', row && 'md:flex')}>
        {!row && (
          <div className="aspect-video w-full bg-teal-100">
            {item.thumbnailUrl ? (
              <img src={item.thumbnailUrl} alt="" loading="lazy" className="size-full object-cover" />
            ) : (
              <div className="flex size-full items-center justify-center text-teal-700">
                <Stethoscope className="size-12" aria-hidden />
              </div>
            )}
          </div>
        )}
        <div className="min-w-0 flex-1 p-4 md:p-6">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap gap-2">
              {item.tags.slice(0, 2).map((t) => <TagChip key={t.id} tag={t} to={`/articles?tag=${t.id}`} />)}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <BookmarkButton postId={item.id} targetType="ARTICLE" bookmarked={item.bookmarked} compact />
              <CardOverflowMenu targetType="ARTICLE" targetId={item.id} authorId={item.author.id} targetLabel={item.title} />
            </div>
          </div>
          <h3 className="mt-3 line-clamp-2 break-words text-h4 font-semibold text-neutral-900 group-hover:text-primary-600">
            <Link to={`/articles/${item.id}`} className="after:absolute after:inset-0">{item.title}</Link>
          </h3>
          <p className="mt-2 line-clamp-2 break-words text-body-md text-neutral-700">{item.excerpt}</p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative z-10 min-w-0"><AuthorLine author={item.author} date={item.createdAt} edited={item.edited} /></div>
            <p className="flex items-center gap-3 text-caption text-neutral-700">
              <span className="inline-flex items-center gap-1"><ArrowBigUp className="size-4" aria-hidden />{item.score}</span>
              <span className="inline-flex items-center gap-1"><MessageSquare className="size-4" aria-hidden />{item.commentCount}</span>
            </p>
          </div>
        </div>
      </article>
    )
  }
  if (!post) return null
  const author = accountById(db, post.authorId)
  const { score } = scoreOf(db, 'article', post.id)
  return (
    <article className={cn('group relative overflow-hidden rounded-lg border border-neutral-200 bg-teal-50 shadow-sm transition-shadow duration-150 hover:shadow-md', row && 'md:flex')}>
      {!row && (
        <div className="aspect-video w-full bg-teal-100">
          {post.images[0] ? <img src={post.images[0]} alt="" loading="lazy" className="size-full object-cover" /> : <div className="flex size-full items-center justify-center text-teal-700"><Stethoscope className="size-12" aria-hidden /></div>}
        </div>
      )}
      <div className="min-w-0 flex-1 p-4 md:p-6">
        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap gap-2">
            {post.tagIds.slice(0, 2).map((id) => <TagChip key={id} tagId={id} />)}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <BookmarkButton postId={post.id} compact />
            <CardOverflowMenu targetType="ARTICLE" targetId={post.id} authorId={post.authorId} targetLabel={post.title} />
          </div>
        </div>
        <h3 className="mt-3 line-clamp-2 break-words text-h4 font-semibold text-neutral-900 group-hover:text-primary-600">
          <Link to={`/articles/${post.id}`} className="after:absolute after:inset-0">{post.title}</Link>
        </h3>
        <p className="mt-2 line-clamp-2 break-words text-body-md text-neutral-700">{excerpt(post.body, 140)}</p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative z-10 min-w-0"><AuthorLine account={author} date={post.createdAt} edited={!!post.editedAt} /></div>
          <p className="flex items-center gap-3 text-caption text-neutral-700">
            <span className="inline-flex items-center gap-1"><Clock className="size-4" aria-hidden />{readingMinutes(post.body)} phút đọc</span>
            <span className="inline-flex items-center gap-1"><ArrowBigUp className="size-4" aria-hidden />{score}</span>
            <span className="inline-flex items-center gap-1"><MessageSquare className="size-4" aria-hidden />{activeComments(db, post.id).length}</span>
          </p>
        </div>
      </div>
    </article>
  )
}

export function PostCard({ post, tagItem }: { post?: Post; tagItem?: TagContentItem }) {
  if (tagItem) {
    const isArticle = tagItem.contentType === 'ARTICLE'
    return (
      <article className={cn('group relative rounded-lg border border-neutral-200 p-4 shadow-sm transition-shadow duration-150 hover:shadow-md md:p-6', isArticle ? 'bg-teal-50' : 'bg-white')}>
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <Badge tone={isArticle ? 'success' : 'info'}>{isArticle ? 'Bài viết' : 'Câu hỏi'}</Badge>
            <AuthorLine author={tagItem.author} date={tagItem.createdAt} edited={tagItem.edited} />
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <BookmarkButton postId={tagItem.id} targetType={tagItem.contentType} bookmarked={tagItem.bookmarked} compact />
            <CardOverflowMenu
              targetType={tagItem.contentType}
              targetId={tagItem.id}
              authorId={tagItem.author.id}
              targetLabel={tagItem.title}
            />
          </div>
        </div>
        <h3 className="mt-3 line-clamp-2 break-words text-h4 text-neutral-900 group-hover:text-primary-600">
          <Link to={`/${isArticle ? 'articles' : 'questions'}/${tagItem.id}`} className="after:absolute after:inset-0">{tagItem.title}</Link>
        </h3>
        <p className="mt-2 line-clamp-2 break-words text-body-md text-neutral-700">{tagItem.excerpt}</p>
        <div className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap gap-2">
            {tagItem.tags.map((t) => <TagChip key={t.id} tag={t} />)}
          </div>
          <p className="flex items-center gap-4 text-caption text-neutral-700">
            {isArticle && tagItem.score !== null && (
              <span className="inline-flex items-center gap-1"><ArrowBigUp className="size-4" aria-hidden />{tagItem.score}</span>
            )}
            <span className="inline-flex items-center gap-1"><MessageSquare className="size-4" aria-hidden />{tagItem.commentCount} bình luận</span>
          </p>
        </div>
      </article>
    )
  }
  if (!post) return null
  return post.kind === 'question' ? <QuestionCard post={post} /> : <ArticleCard post={post} row />
}

// ---------- Images ----------
function normalizeImageItem(item: string | ImageInfo, index: number) {
  if (typeof item === 'string') {
    return { key: `img-${index}`, thumb: item, display: item, original: item }
  }
  return {
    key: item.imageId,
    thumb: item.thumbnailUrl,
    display: item.displayUrl,
    original: item.originalUrl,
  }
}

export function Lightbox({ images, start, onClose }: { images: Array<string | ImageInfo>; start: number; onClose: () => void }) {
  const normalized = images.map(normalizeImageItem)
  const [index, setIndex] = useState(start)
  const [zoom, setZoom] = useState(1)
  const [rotate, setRotate] = useState(0)
  const current = normalized[index] ?? normalized[0]
  const go = (d: number) => {
    setIndex((i) => (i + d + normalized.length) % normalized.length)
    setZoom(1)
    setRotate(0)
  }
  if (!current) return null
  return (
    <Modal open onClose={onClose} title={`Ảnh ${index + 1}/${normalized.length}`} size="lg">
      <div className="flex flex-wrap items-center justify-center gap-1 pb-3">
        <IconButton label="Thu nhỏ" disabled={zoom <= 0.5} onClick={() => setZoom((z) => Math.max(0.5, z - 0.5))}><ZoomOut className="size-5" /></IconButton>
        <span className="w-14 text-center text-body-md font-semibold tabular-nums">{Math.round(zoom * 100)}%</span>
        <IconButton label="Phóng to" disabled={zoom >= 4} onClick={() => setZoom((z) => Math.min(4, z + 0.5))}><ZoomIn className="size-5" /></IconButton>
        <IconButton label="Xoay 90 độ" onClick={() => setRotate((r) => r + 90)}><RotateCw className="size-5" /></IconButton>
        <a
          href={current.original}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (!isPendingPreview(current.original)) return
            e.preventDefault()
            // Cửa sổ mới không gửi được Bearer nên tải blob rồi mở bằng object URL.
            apiClient.fetchPreviewBlob(current.original).then((blob) => window.open(URL.createObjectURL(blob), '_blank', 'noopener')).catch(() => undefined)
          }}
          className="ml-2 inline-flex h-11 items-center gap-1.5 rounded-md border border-neutral-300 px-3 text-body-md font-semibold text-primary-700 hover:bg-neutral-100"
        >
          <ExternalLink className="size-4" aria-hidden />Xem ảnh gốc
        </a>
      </div>
      <div className="flex h-[55dvh] items-center justify-center overflow-auto rounded-md bg-primary-950">
        <AuthImage src={current.display} alt={`Ảnh đính kèm số ${index + 1}`} className="max-h-full max-w-full transition-transform duration-150" style={{ transform: `scale(${zoom}) rotate(${rotate}deg)` }} />
      </div>
      {normalized.length > 1 && (
        <div className="mt-3 flex justify-between">
          <Button variant="outline" icon={<ChevronLeft className="size-4" />} onClick={() => go(-1)}>Ảnh trước</Button>
          <Button variant="outline" onClick={() => go(1)}>Ảnh sau<ChevronRight className="size-4" /></Button>
        </div>
      )}
    </Modal>
  )
}

export function ImageGrid({ images, label = 'Ảnh đính kèm' }: { images: Array<string | ImageInfo>; label?: string }) {
  const [open, setOpen] = useState<number | null>(null)
  if (images.length === 0) return null
  const normalized = images.map(normalizeImageItem)
  return (
    <>
      <ul className="flex gap-3 overflow-x-auto py-1">
        {normalized.map((img, i) => (
          <li key={img.key} className="shrink-0">
            <button type="button" onClick={() => setOpen(i)} aria-label={`Phóng to ${label.toLowerCase()} số ${i + 1}`} className="block overflow-hidden rounded-md border border-neutral-200">
              <AuthImage src={img.thumb} alt={`${label} số ${i + 1}`} className="size-28 object-cover md:size-32" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && <Lightbox images={images} start={open} onClose={() => setOpen(null)} />}
    </>
  )
}

interface UploadQueueItem {
  localId: string
  file: File
  progress: number
  status: 'uploading' | 'error'
  errorMessage?: string
}

/** Ảnh công khai (/media/content/...) dùng thẳng; URL xem trước ký của ảnh chờ gắn cần Bearer nên tải thành blob (contract 01, mục 1.3). */
const isPendingPreview = (src: string) => /\/images\/[^/]+\/preview\//.test(src)

function AuthImage({ src, alt, className, style }: { src: string; alt: string; className?: string; style?: React.CSSProperties }) {
  const needsAuth = isPendingPreview(src)
  const [loaded, setLoaded] = useState<{ src: string; url: string } | null>(null)
  useEffect(() => {
    if (!needsAuth) return
    let objectUrl: string | null = null
    let cancelled = false
    apiClient.fetchPreviewBlob(src).then((blob) => {
      if (cancelled) return
      objectUrl = URL.createObjectURL(blob)
      setLoaded({ src, url: objectUrl })
    }).catch(() => undefined)
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [src, needsAuth])
  const shown = needsAuth ? (loaded?.src === src ? loaded.url : undefined) : src
  return shown ? <img src={shown} alt={alt} className={className} style={style} /> : <div role="img" aria-label={alt} className={cn(className, 'bg-neutral-100')} />
}

export function ImageUploader({
  images,
  onChange,
  max,
  label = 'Ảnh đính kèm',
  existingIds = [],
  removedIds = [],
  onToggleRemoveExisting,
  onUploadingChange,
}: {
  images: ImageInfo[]
  onChange: (v: ImageInfo[]) => void
  max: number
  label?: string
  existingIds?: string[]
  removedIds?: string[]
  onToggleRemoveExisting?: (imageId: string) => void
  onUploadingChange?: (uploading: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const imagesRef = useRef(images)
  useEffect(() => {
    imagesRef.current = images
  }, [images])
  const uploadMutation = useUploadImage()
  const [queue, setQueue] = useState<UploadQueueItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)

  const removedSet = new Set(removedIds)
  const existingSet = new Set(existingIds)
  const activeCount = images.filter((img) => !removedSet.has(img.imageId)).length
  const uploadingItems = queue.filter((item) => item.status === 'uploading')
  const isUploading = uploadingItems.length > 0
  const full = activeCount + uploadingItems.length >= max

  useEffect(() => {
    onUploadingChange?.(isUploading)
  }, [isUploading, onUploadingChange])

  const startUpload = async (file: File, localId: string) => {
    try {
      const uploaded = await uploadMutation.mutateAsync({
        file,
        onProgress: (percent) => {
          setQueue((prev) => prev.map((it) => (it.localId === localId ? { ...it, progress: percent } : it)))
        },
      })
      setQueue((prev) => prev.filter((it) => it.localId !== localId))
      const next = [...imagesRef.current, uploaded]
      imagesRef.current = next
      onChange(next)
    } catch (err) {
      const mapped = mapImageUploadError(err)
      setQueue((prev) =>
        prev.map((it) => (it.localId === localId ? { ...it, status: 'error', errorMessage: mapped.message } : it)),
      )
    }
  }

  const add = (files: FileList | null) => {
    if (!files || files.length === 0) return
    setError(null)
    const fileArray = Array.from(files)
    const remainingSlots = max - (activeCount + uploadingItems.length)
    if (fileArray.length > remainingSlots) {
      setError(`Chỉ được đính kèm tối đa ${max} ảnh. Bạn còn thêm được ${Math.max(0, remainingSlots)} ảnh.`)
      return
    }
    const entries: UploadQueueItem[] = fileArray.map((file) => ({
      localId: uid('up'),
      file,
      progress: 0,
      status: 'uploading',
    }))
    setQueue((prev) => [...prev, ...entries])
    for (const entry of entries) {
      void startUpload(entry.file, entry.localId)
    }
    if (input.current) input.current.value = ''
  }

  const retryUpload = (item: UploadQueueItem) => {
    setError(null)
    setQueue((prev) =>
      prev.map((it) => (it.localId === item.localId ? { ...it, status: 'uploading', progress: 0, errorMessage: undefined } : it)),
    )
    void startUpload(item.file, item.localId)
  }

  const dismissUpload = (localId: string) => {
    setQueue((prev) => prev.filter((it) => it.localId !== localId))
  }

  const handleToggleExisting = (imageId: string) => {
    if (!onToggleRemoveExisting) return
    if (removedSet.has(imageId) && activeCount + uploadingItems.length >= max) {
      setError(`Đã đạt giới hạn tối đa ${max} ảnh. Hãy gỡ bớt ảnh khác trước khi hoàn tác.`)
      return
    }
    setError(null)
    onToggleRemoveExisting(imageId)
  }

  return (
    <div>
      <p className="mb-2 text-body-md font-medium text-neutral-900">
        {label} <span className="font-normal text-neutral-700">({activeCount}/{max})</span>
      </p>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (!full) add(e.dataTransfer.files) }}
        className={cn(
          'rounded-md border-2 border-dashed p-4 text-center transition-colors duration-150',
          drag ? 'border-primary-500 bg-primary-50' : 'border-primary-400',
          full && 'border-neutral-300 bg-neutral-100',
        )}
      >
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          hidden
          onChange={(e) => add(e.target.files)}
          aria-label={`Tải lên ${label.toLowerCase()} (tối đa ${LIMITS.fileSizeMB} Megabytes mỗi ảnh)`}
        />
        <Button
          variant="outline"
          size="lg"
          icon={<ImagePlus className="size-5" />}
          loading={isUploading}
          disabled={full}
          onClick={() => input.current?.click()}
          className="w-full md:w-auto"
        >
          {isUploading ? `Đang tải lên (${uploadingItems.length})…` : 'Chọn ảnh từ thiết bị'}
        </Button>
        <p className="mt-2 text-caption text-neutral-700">
          Hoặc kéo thả ảnh vào đây. JPEG, PNG, WEBP, GIF tĩnh; tối đa {LIMITS.fileSizeMB}MB/ảnh. Còn lại: {Math.max(0, max - activeCount)}/{max} ảnh.
        </p>
      </div>
      {error && <p role="alert" className="mt-2 text-caption text-danger-700">{error}</p>}

      {queue.length > 0 && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {queue.map((item) => (
            <li
              key={item.localId}
              className={cn(
                'rounded-md border p-3 text-body-md',
                item.status === 'error' ? 'border-danger-600 bg-danger-100/50' : 'border-neutral-200 bg-neutral-50',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-neutral-900">{item.file.name}</span>
                {item.status === 'uploading' ? (
                  <span className="shrink-0 text-caption font-semibold tabular-nums text-primary-700">{item.progress}%</span>
                ) : (
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" variant="outline" onClick={() => retryUpload(item)}>Thử lại</Button>
                    <Button size="sm" variant="ghost" onClick={() => dismissUpload(item.localId)}>Bỏ</Button>
                  </div>
                )}
              </div>
              {item.status === 'uploading' && (
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`Tiến độ tải ${item.file.name}`}>
                  <div className="h-full bg-primary-600 transition-all duration-150" style={{ width: `${item.progress}%` }} />
                </div>
              )}
              {item.status === 'error' && item.errorMessage && (
                <p role="alert" className="mt-1 text-caption text-danger-700">{item.errorMessage}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {images.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-3">
          {images.map((img, i) => {
            const isExisting = existingSet.has(img.imageId)
            const markedRemoved = removedSet.has(img.imageId)
            return (
              <li key={img.imageId} className="relative">
                <AuthImage
                  src={img.thumbnailUrl}
                  alt={`${label} số ${i + 1}`}
                  className={cn(
                    'size-20 rounded-md border border-neutral-200 object-cover transition-opacity duration-150',
                    markedRemoved && 'opacity-40 grayscale',
                  )}
                />
                {markedRemoved && (
                  <span className="absolute inset-x-1 bottom-1 rounded-sm bg-neutral-900/80 px-1 py-0.5 text-center text-[10px] font-semibold text-white">
                    Sẽ gỡ
                  </span>
                )}
                {isExisting && onToggleRemoveExisting ? (
                  <button
                    type="button"
                    aria-label={markedRemoved ? `Hoàn tác gỡ ảnh số ${i + 1}` : `Đánh dấu gỡ ảnh số ${i + 1}`}
                    onClick={() => handleToggleExisting(img.imageId)}
                    className={cn(
                      'touch-target absolute -top-2 -right-2 inline-flex size-7 items-center justify-center rounded-full text-white shadow-md',
                      markedRemoved ? 'bg-primary-700' : 'bg-danger-600',
                    )}
                  >
                    {markedRemoved ? <RotateCcw className="size-4" /> : <Trash2 className="size-4" />}
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`Gỡ ảnh số ${i + 1}`}
                    onClick={() => onChange(images.filter((item) => item.imageId !== img.imageId))}
                    className="touch-target absolute -top-2 -right-2 inline-flex size-7 items-center justify-center rounded-full bg-danger-600 text-white shadow-md"
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// ---------- Status badges ----------
const STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: 'Chờ xử lý', tone: 'warning' },
  REVIEWING: { label: 'Đang xem xét', tone: 'info' },
  APPROVED: { label: 'Đã phê duyệt', tone: 'success' },
  REJECTED: { label: 'Bị từ chối', tone: 'danger' },
  REVOKED: { label: 'Đã thu hồi', tone: 'neutral' },
  CANCELLED: { label: 'Đã huỷ', tone: 'neutral' },
  RESOLVED: { label: 'Đã giải quyết', tone: 'success' },
  ACTIVE: { label: 'Đang hoạt động', tone: 'success' },
  SUSPENDED: { label: 'Tạm khoá', tone: 'danger' },
  UNVERIFIED: { label: 'Chưa xác minh email', tone: 'neutral' },
  DELETED: { label: 'Đã xoá', tone: 'neutral' },
  NEW: { label: 'Nộp lần đầu', tone: 'neutral' },
  RESUBMISSION: { label: 'Nộp lại', tone: 'neutral' },
  UPDATE: { label: 'Cập nhật', tone: 'neutral' },
  HIGH: { label: 'Cao', tone: 'danger' },
  MEDIUM: { label: 'Trung bình', tone: 'warning' },
}
export function StatusBadge({ status, override }: { status: string; override?: string }) {
  const s = STATUS[status] ?? { label: status, tone: 'neutral' as Tone }
  return <Badge tone={s.tone}>{override ?? s.label}</Badge>
}

/** Có thể dùng độc lập (kèm nút) hoặc điều khiển từ ngoài (`controlledOpen` + `noTrigger`) khi nút kích hoạt nằm trong menu tự đóng. */
export function ReportButton({
  targetType,
  targetId,
  targetLabel,
  compact,
  controlledOpen,
  onControlledClose,
  noTrigger,
}: {
  targetType: LegacyOrApiReportTargetType
  targetId: string
  targetLabel?: string
  compact?: boolean
  controlledOpen?: boolean
  onControlledClose?: () => void
  noTrigger?: boolean
}) {
  const me = useAuthStore((state) => state.currentUser)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const [innerOpen, setInnerOpen] = useState(false)
  const open = controlledOpen ?? innerOpen
  const close = () => (controlledOpen === undefined ? setInnerOpen(false) : onControlledClose?.())

  if (!isAuthenticated || !me || me.status !== 'ACTIVE' || me.role === 'ADMIN') return null

  return (
    <>
      {!noTrigger && (
        <button
          type="button"
          onClick={() => setInnerOpen(true)}
          className="inline-flex h-11 items-center gap-2 rounded-md px-2 text-body-md font-semibold text-neutral-700 hover:bg-neutral-100"
          aria-label="Báo cáo vi phạm"
        >
          <Flag className="size-5" aria-hidden />
          {!compact && 'Báo cáo'}
        </button>
      )}
      <ReportModal
        open={open}
        onClose={close}
        targetType={normalizeReportTargetType(targetType)}
        targetId={targetId}
        targetLabel={targetLabel}
      />
    </>
  )
}

// ---------- Revision history (REQ-SOC-013: xem snapshot; Article có thêm Diff View, không khôi phục) ----------
function DiffBlock({ lines, label }: { lines: DiffLine[]; label: string }) {
  const changed = lines.filter((l) => l.kind !== 'same').length
  // Thu gọn các dòng không đổi, giữ 1 dòng ngữ cảnh quanh phần thay đổi.
  const show = lines.map((l, i) => l.kind !== 'same' || lines[i - 1]?.kind === 'add' || lines[i - 1]?.kind === 'del' || lines[i + 1]?.kind === 'add' || lines[i + 1]?.kind === 'del')
  const rows: (DiffLine | { kind: 'gap'; count: number })[] = []
  lines.forEach((l, i) => {
    if (show[i]) rows.push(l)
    else if (rows[rows.length - 1]?.kind === 'gap') (rows[rows.length - 1] as { kind: 'gap'; count: number }).count++
    else rows.push({ kind: 'gap', count: 1 })
  })
  return (
    <div className="rounded-md border border-neutral-200" role="group" aria-label={label}>
      <p className="border-b border-neutral-200 px-3 py-2 text-caption font-semibold text-neutral-700">{label} · {changed === 0 ? 'Không thay đổi' : `${changed} dòng thay đổi`}</p>
      <ul className="divide-y divide-neutral-100">
        {rows.map((l, i) => l.kind === 'gap' ? (
          <li key={i} className="px-3 py-1.5 text-caption text-neutral-700">… {l.count} dòng không thay đổi</li>
        ) : (
          <li key={i} className={cn('flex gap-3 px-3 py-1.5 text-body-md', l.kind === 'add' && 'bg-success-100 text-neutral-900', l.kind === 'del' && 'bg-danger-100 text-neutral-900')}>
            <span className={cn('w-16 shrink-0 text-caption font-semibold', l.kind === 'add' ? 'text-success-700' : l.kind === 'del' ? 'text-danger-700' : 'text-neutral-500')}>
              {l.kind === 'add' ? '[+] Thêm' : l.kind === 'del' ? '[-] Xóa' : ''}
            </span>
            <span className={cn('min-w-0 whitespace-pre-wrap break-words', l.kind === 'del' && 'line-through')}>{l.text === '' ? ' ' : l.text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function RevisionButton({
  targetType,
  targetId,
  revisionCount,
  edited,
  label = 'Lịch sử',
  diff = false,
}: {
  targetType: 'QUESTION' | 'ARTICLE' | 'COMMENT'
  targetId: string
  revisionCount?: number
  edited?: boolean
  label?: string
  diff?: boolean
}) {
  const me = useCurrentUser()
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState<number | null>(null)
  const [mode, setMode] = useState<'view' | 'compare'>('view')
  const [fromV, setFromV] = useState<number | null>(null)
  const [toV, setToV] = useState<number | null>(null)
  const revisionsQuery = useRevisions(targetType, targetId, page, open && me?.role !== 'ADMIN')

  // BR-03: Admin không có quyền xem lịch sử chỉnh sửa trong hợp đồng API-SOC-17.
  if (me?.role === 'ADMIN') return null
  const knownCount = revisionCount ?? (edited ? 2 : 1)
  if (!edited && knownCount < 2) return null

  const revisions = revisionsQuery.data?.items ?? []
  const highestVersion = revisions[0]?.revisionNumber
  const current = revisions.find((r) => r.revisionNumber === version) ?? revisions[0]
  const canCompare = diff && revisions.length >= 2

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPage(1)
          setVersion(null)
          setMode('view')
          setFromV(null)
          setToV(null)
          setOpen(true)
        }}
        className="inline-flex h-11 items-center gap-2 rounded-md px-2 text-body-md font-semibold text-primary-500 hover:bg-neutral-100"
      >
        <History className="size-5" aria-hidden />
        {revisionCount ? `${label} (${revisionCount})` : label}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Lịch sử chỉnh sửa" size="lg">
        {revisionsQuery.isLoading ? (
          <SkeletonList count={2} />
        ) : revisionsQuery.isError ? (
          <ErrorBanner message={revisionsQuery.error.message || 'Không tải được lịch sử chỉnh sửa.'} onRetry={() => void revisionsQuery.refetch()} />
        ) : revisions.length === 0 ? (
          <p className="text-body-md text-neutral-700">Chưa có lịch sử chỉnh sửa.</p>
        ) : (
          <>
            {diff && (
              <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Chế độ xem">
                {(['view', 'compare'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={m === 'compare' && !canCompare}
                    aria-pressed={mode === m}
                    onClick={() => setMode(m)}
                    className={cn(
                      'h-11 rounded-md border px-4 text-body-md font-semibold disabled:opacity-50',
                      mode === m ? 'border-primary-700 bg-primary-50 text-primary-700' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100',
                    )}
                  >
                    {m === 'view' ? 'Xem phiên bản' : 'So sánh phiên bản'}
                  </button>
                ))}
                {!canCompare && <span className="text-caption text-neutral-700">Cần ít nhất 2 phiên bản để so sánh.</span>}
              </div>
            )}

            {canCompare && mode === 'compare' ? (() => {
              const a = revisions.find((r) => r.revisionNumber === fromV) ?? revisions[1]
              const b = revisions.find((r) => r.revisionNumber === toV) ?? revisions[0]
              const imgDiff = diffImagesById(a.images, b.images)
              const sel = 'h-11 rounded-md border border-neutral-300 bg-white px-3 text-body-md'
              return (
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="text-body-md">Bản A
                      <select className={cn(sel, 'ml-2')} value={a.revisionNumber} onChange={(e) => setFromV(Number(e.target.value))}>
                        {revisions.map((r) => <option key={r.id} value={r.revisionNumber}>Phiên bản {r.revisionNumber}</option>)}
                      </select>
                    </label>
                    <span aria-hidden>→</span>
                    <label className="text-body-md">Bản B
                      <select className={cn(sel, 'ml-2')} value={b.revisionNumber} onChange={(e) => setToV(Number(e.target.value))}>
                        {revisions.map((r) => <option key={r.id} value={r.revisionNumber}>Phiên bản {r.revisionNumber}</option>)}
                      </select>
                    </label>
                  </div>
                  {a.revisionNumber === b.revisionNumber ? (
                    <p className="mt-4 text-body-md text-neutral-700" role="status">Hãy chọn hai phiên bản khác nhau để so sánh.</p>
                  ) : (
                    <div className="mt-4 space-y-4">
                      <p className="text-body-md text-neutral-700">
                        So sánh <span className="font-semibold">Phiên bản {a.revisionNumber}</span> ({formatDateTime(a.createdAt)}) với{' '}
                        <span className="font-semibold">Phiên bản {b.revisionNumber}</span> ({formatDateTime(b.createdAt)}).
                      </p>
                      <DiffBlock label="Tiêu đề" lines={diffLines(a.titleSnapshot ?? '', b.titleSnapshot ?? '')} />
                      <DiffBlock label="Nội dung" lines={diffLines(a.bodySnapshot, b.bodySnapshot)} />
                      <p className="text-body-md text-neutral-700">
                        Ảnh: thêm {imgDiff.added}, gỡ {imgDiff.removed}, giữ {imgDiff.kept}.
                      </p>
                    </div>
                  )}
                  <p className="mt-3 text-caption text-neutral-700">Chỉ để đối chiếu; không khôi phục được phiên bản cũ.</p>
                </div>
              )
            })() : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {revisions.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setVersion(r.revisionNumber)}
                      aria-pressed={r.revisionNumber === current?.revisionNumber}
                      className={cn(
                        'h-11 rounded-md border px-4 text-body-md font-semibold',
                        r.revisionNumber === current?.revisionNumber
                          ? 'border-primary-700 bg-primary-50 text-primary-700'
                          : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100',
                      )}
                    >
                      Phiên bản {r.revisionNumber}
                      {page === 1 && r.revisionNumber === highestVersion && ' (hiện tại)'}
                    </button>
                  ))}
                </div>
                {current && (
                  <>
                    <div className="mt-4 flex flex-wrap items-center gap-3 text-body-md text-neutral-700">
                      <span>Lưu lúc <time className="font-semibold">{formatDateTime(current.createdAt)}</time> bởi</span>
                      <AuthorLine author={current.editedBy} date={current.createdAt} size={28} />
                    </div>
                    <div className="mt-4 rounded-md border border-neutral-200 p-4">
                      {current.titleSnapshot && <h3 className="mb-3 text-h3">{current.titleSnapshot}</h3>}
                      <Markdown>{current.bodySnapshot}</Markdown>
                      {current.images.length > 0 && (
                        <div className="mt-4"><ImageGrid images={current.images} label="Ảnh của phiên bản" /></div>
                      )}
                    </div>
                  </>
                )}
                <p className="mt-3 text-caption text-neutral-700">Mỗi lần lưu chỉnh sửa tạo một phiên bản mới; các phiên bản cũ được giữ nguyên để tham chiếu.</p>
              </>
            )}

            {revisionsQuery.data && revisionsQuery.data.totalPages > 1 && (
              <div className="mt-4 border-t border-neutral-200 pt-4">
                <Pagination
                  page={revisionsQuery.data.page}
                  pageCount={revisionsQuery.data.totalPages}
                  onChange={(nextPage) => {
                    setPage(nextPage)
                    setVersion(null)
                    setFromV(null)
                    setToV(null)
                  }}
                  summary={`${revisionsQuery.data.totalItems} phiên bản`}
                />
              </div>
            )}
          </>
        )}
      </Modal>
    </>
  )
}

// ---------- Admin: xoá nội dung ngay trên trang chi tiết (BR-03) ----------
export function AdminRemoveButton({ targetType, targetId, onDone }: { targetType: 'question' | 'article' | 'comment'; targetId: string; onDone?: () => void }) {
  const me = useCurrentUser()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const { run, loading, error } = useAction()
  if (me?.role !== 'ADMIN') return null
  const submit = async () => {
    const ok = await run(() => call(() => { api.removeContent(targetType, targetId, reason); return true }), { silent: true })
    if (ok) {
      toast.success('Đã gỡ nội dung và ghi Audit Log')
      setOpen(false)
      onDone?.()
    }
  }
  return (
    <>
      <Button variant="danger" size="sm" icon={<Trash2 className="size-4" />} onClick={() => setOpen(true)}>Xoá nội dung</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Xác nhận gỡ nội dung vi phạm" tone="danger"
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>Huỷ</Button><Button variant="danger" loading={loading} onClick={submit}>Xác nhận gỡ vĩnh viễn</Button></>}>
        <p className="text-body-md text-neutral-700">Nội dung và toàn bộ bình luận con sẽ bị xoá, không thể khôi phục.</p>
        <div className="mt-4"><Textarea label="Lý do kiểm duyệt (ghi vào Audit Log)" required value={reason} onChange={(e) => setReason(e.target.value)} max={LIMITS.reason} error={error?.message} /></div>
      </Modal>
    </>
  )
}

/** Thanh hành động của chính chủ nội dung: sửa / xoá. */
export function OwnerActions({
  postId,
  kind,
  authorId,
}: {
  postId: string
  kind: PostKind
  authorId: string
}) {
  const me = useCurrentUser()
  const navigate = useNavigate()
  const deleteQuestion = useDeleteQuestion()
  const deleteArticle = useDeleteArticle()
  const [confirmOpen, setConfirmOpen] = useState(false)
  if (me?.id !== authorId) return null
  if (kind === 'article' && me.role !== 'VERIFIED_DOCTOR') return null

  const base = kind === 'question' ? '/questions' : '/articles'
  const noun = kind === 'question' ? 'câu hỏi' : 'bài viết'
  const loading = deleteQuestion.isPending || deleteArticle.isPending

  const remove = async () => {
    try {
      if (kind === 'question') await deleteQuestion.mutateAsync(postId)
      else await deleteArticle.mutateAsync(postId)
      setConfirmOpen(false)
      toast.success('Đã xoá nội dung')
      navigate(kind === 'question' ? '/' : '/articles')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xoá nội dung.')
    }
  }
  return (
    <>
      <Link to={`${base}/${postId}/edit`} className="inline-flex h-11 items-center gap-2 rounded-md px-2 text-body-md font-semibold text-neutral-700 hover:bg-neutral-100">
        <Pencil className="size-5" aria-hidden />Sửa
      </Link>
      <Button variant="ghost" className="h-11 px-2 text-danger-700" icon={<Trash2 className="size-5" />} onClick={() => setConfirmOpen(true)}>Xoá</Button>
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Xoá ${noun}?`}
        tone="danger"
        size="sm"
        footer={<><Button variant="outline" onClick={() => setConfirmOpen(false)}>Huỷ</Button><Button variant="danger" loading={loading} onClick={() => void remove()}>Xoá {noun}</Button></>}
      >
        <p className="text-body-md text-neutral-700">Mọi bình luận và ảnh liên quan cũng sẽ bị xoá và không thể khôi phục.</p>
      </Modal>
    </>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-h2 text-primary-900 md:text-h1">{children}</h1>
      {action}
    </div>
  )
}
