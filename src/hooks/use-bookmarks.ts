import { skipToken, useInfiniteQuery, useIsMutating, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query'
import { useCallback, useSyncExternalStore } from 'react'
import { bookmarksApi, type BookmarkInput, type BookmarkItem, type BookmarkPage } from '../api/bookmarks'
import type { ArticleDetail, TagContentItem } from '../api/client'
import { toast } from '../components/ui'
import { useAuthStore } from '../store/auth'

type BookmarkTarget = Pick<BookmarkInput, 'targetType' | 'targetId'>
type BookmarkPages = InfiniteData<BookmarkPage, string | null>
type RemovedBookmark = { item: BookmarkItem; pageIndex: number; itemIndex: number }
type ContentItem = Pick<ArticleDetail, 'id' | 'bookmarked'> & Partial<Pick<TagContentItem, 'contentType'>>
type ContentData = ContentItem | InfiniteData<{ items: ContentItem[] }>

export const bookmarkKeys = {
  all: (userId: string | null) => ['bookmarks', userId] as const,
  list: (userId: string | null) => [...bookmarkKeys.all(userId), 'list'] as const,
  status: (userId: string | null, target: BookmarkTarget) => [...bookmarkKeys.all(userId), 'status', target.targetType, target.targetId] as const,
  mutation: (userId: string | null) => [...bookmarkKeys.all(userId), 'toggle'] as const,
}

function sameTarget(left: BookmarkTarget, right: BookmarkTarget) {
  return left.targetType === right.targetType && left.targetId === right.targetId
}

function contentKeys(userId: string | null, target: BookmarkTarget) {
  return [
    [target.targetType === 'QUESTION' ? 'question' : 'article', target.targetId],
    [target.targetType === 'QUESTION' ? 'questions' : 'articles'],
    ['tag-contents'],
    ...(target.targetType === 'ARTICLE' ? [['doctor-articles', userId]] : []),
  ]
}

function matchesContent(item: ContentItem, target: BookmarkTarget) {
  return item.id === target.targetId && (!item.contentType || item.contentType === target.targetType)
}

function updateContent(client: QueryClient, userId: string | null, input: BookmarkInput) {
  const updateItem = (item: ContentItem) => matchesContent(item, input) ? { ...item, bookmarked: input.bookmarked } : item
  for (const queryKey of contentKeys(userId, input)) {
    for (const [key, data] of client.getQueriesData<ContentData>({ queryKey })) {
      if (!data) continue
      const updatedAt = client.getQueryState(key)?.dataUpdatedAt ?? 0
      // Thao tác cục bộ không biến cờ lưu cũ của mục khác thành phản hồi máy chủ mới.
      client.setQueryData<ContentData>(key, 'pages' in data
        ? { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map(updateItem) })) }
        : updateItem(data), { updatedAt })
    }
  }
}

function newerContentBookmark(client: QueryClient, userId: string | null, target: BookmarkTarget, updatedAt: number) {
  let latest = updatedAt
  let bookmarked: boolean | undefined
  for (const queryKey of contentKeys(userId, target)) {
    for (const query of client.getQueryCache().findAll({ queryKey })) {
      if (query.state.dataUpdatedAt < latest || !query.state.data) continue
      const data = query.state.data as ContentData
      const item = 'pages' in data ? data.pages.flatMap((page) => page.items).find((candidate) => matchesContent(candidate, target)) : matchesContent(data, target) ? data : undefined
      if (item) {
        latest = query.state.dataUpdatedAt
        bookmarked = item.bookmarked
      }
    }
  }
  return bookmarked
}

export function bookmarkQueryOptions(userId: string | null) {
  return {
    queryKey: bookmarkKeys.list(userId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }: { pageParam: string | null; signal: AbortSignal }) => bookmarksApi.list(pageParam, signal),
    getNextPageParam: (lastPage: BookmarkPage) => lastPage.hasMore ? lastPage.nextCursor ?? undefined : undefined,
  }
}

export function useBookmarks() {
  const userId = useAuthStore((state) => state.currentUser?.id ?? null)
  const enabled = useAuthStore((state) => state.isAuthenticated && state.currentUser?.status === 'ACTIVE' && state.currentUser.role !== 'ADMIN')
  return useInfiniteQuery({ ...bookmarkQueryOptions(userId), enabled })
}

export function bookmarkMutationOptions(client: QueryClient, userId: string | null) {
  const isCurrentUser = () => !!userId && useAuthStore.getState().currentUser?.id === userId
  return {
    mutationKey: bookmarkKeys.mutation(userId),
    mutationFn: (input: BookmarkInput) => {
      if (!isCurrentUser()) throw new Error('Phiên đăng nhập đã thay đổi. Vui lòng thử lại.')
      return bookmarksApi.set(input)
    },
    onMutate: async (input: BookmarkInput) => {
      if (!isCurrentUser()) throw new Error('Phiên đăng nhập đã thay đổi. Vui lòng thử lại.')
      await Promise.all([
        client.cancelQueries({ queryKey: bookmarkKeys.list(userId), exact: true }),
        ...contentKeys(userId, input).map((queryKey) => client.cancelQueries({ queryKey })),
      ])
      if (!isCurrentUser()) throw new Error('Phiên đăng nhập đã thay đổi. Vui lòng thử lại.')
      const statusKey = bookmarkKeys.status(userId, input)
      const previousStatus = newerContentBookmark(client, userId, input, client.getQueryState(statusKey)?.dataUpdatedAt ?? 0)
        ?? client.getQueryData<boolean>(statusKey)
      const removed: RemovedBookmark[] = []
      client.setQueryData<BookmarkPages>(bookmarkKeys.list(userId), (previous) => {
        if (!previous || input.bookmarked) return previous
        return {
          ...previous,
          pages: previous.pages.map((page, pageIndex) => ({
            ...page,
            items: page.items.filter((item, itemIndex) => {
              if (!sameTarget(item, input)) return true
              removed.push({ item, pageIndex, itemIndex })
              return false
            }),
          })),
        }
      })
      updateContent(client, userId, input)
      client.setQueryData(statusKey, input.bookmarked)
      return { previousStatus, removed }
    },
    onError: (error: Error, input: BookmarkInput, context: { previousStatus: boolean | undefined; removed: RemovedBookmark[] } | undefined) => {
      if (!isCurrentUser()) return
      if (context) {
        // Chỉ hoàn tác mục bị lỗi, không khôi phục các mục khác đã bỏ lưu đồng thời.
        client.setQueryData<BookmarkPages>(bookmarkKeys.list(userId), (current) => {
          if (!current || context.removed.length === 0) return current
          const pages = current.pages.map((page) => ({ ...page, items: [...page.items] }))
          for (const { item, pageIndex, itemIndex } of context.removed) {
            if (pages.some((page) => page.items.some((candidate) => sameTarget(candidate, item)))) continue
            const page = pages[Math.min(pageIndex, pages.length - 1)]
            if (page) {
              page.items.splice(Math.min(itemIndex, page.items.length), 0, item)
              page.items.sort((left, right) => right.bookmarkedAt.localeCompare(left.bookmarkedAt))
            }
          }
          return { ...current, pages }
        })
        const bookmarked = context.previousStatus ?? !input.bookmarked
        updateContent(client, userId, { ...input, bookmarked })
        client.setQueryData(bookmarkKeys.status(userId, input), bookmarked)
      }
      toast.error(error.message || 'Không thể cập nhật nội dung đã lưu. Vui lòng thử lại.')
    },
    onSuccess: (result: Awaited<ReturnType<typeof bookmarksApi.set>>, input: BookmarkInput) => {
      if (!isCurrentUser()) return
      updateContent(client, userId, { ...input, bookmarked: result.bookmarked })
      client.setQueryData(bookmarkKeys.status(userId, input), result.bookmarked)
      toast.success(result.bookmarked ? 'Đã lưu vào bộ sưu tập' : 'Đã bỏ lưu')
    },
    onSettled: (_result: unknown, _error: unknown, input: BookmarkInput) => {
      // Một lần tải lại sau thao tác cuối cùng tránh làm xuất hiện lại mục đang bỏ lưu.
      if (isCurrentUser() && client.isMutating({ mutationKey: bookmarkKeys.mutation(userId), exact: true }) === 1) {
        return Promise.all([
          client.invalidateQueries({ queryKey: bookmarkKeys.all(userId) }),
          ...contentKeys(userId, input).map((queryKey) => client.invalidateQueries({ queryKey })),
        ])
      }
    },
  }
}

export function useBookmarkMutation() {
  const client = useQueryClient()
  const userId = useAuthStore((state) => state.currentUser?.id ?? null)
  return useMutation(bookmarkMutationOptions(client, userId))
}

export function useBookmarkStatus(targetType: BookmarkInput['targetType'], targetId: string, initialBookmarked = false) {
  const userId = useAuthStore((state) => state.currentUser?.id ?? null)
  const client = useQueryClient()
  const target = { targetType, targetId }
  const status = useQuery<boolean>({ queryKey: bookmarkKeys.status(userId, target), queryFn: skipToken })
  const list = client.getQueryData<BookmarkPages>(bookmarkKeys.list(userId))
  const pending = useIsMutating({
    mutationKey: bookmarkKeys.mutation(userId),
    exact: true,
    predicate: (mutation) => {
      const input = mutation.state.variables as BookmarkInput | undefined
      return !!input && sameTarget(input, target)
    },
  }) > 0
  const subscribeContent = useCallback((notify: () => void) => client.getQueryCache().subscribe((event) => {
    if (event.type === 'updated' && contentKeys(userId, { targetType, targetId }).some((key) => key.every((part, index) => event.query.queryKey[index] === part))) notify()
  }), [client, userId, targetType, targetId])
  // Phản hồi nội dung mới hơn thay thế overlay; request đang chờ vẫn giữ trạng thái lạc quan.
  const contentBookmarked = useSyncExternalStore(
    subscribeContent,
    () => pending ? undefined : newerContentBookmark(client, userId, target, status.dataUpdatedAt),
    () => undefined,
  )
  return { bookmarked: contentBookmarked ?? status.data ?? (list?.pages.some((page) => page.items.some((item) => sameTarget(item, target))) ? true : initialBookmarked), pending }
}
