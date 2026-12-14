import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import {
  apiClient,
  type NotificationListResponse,
  type UnreadNotificationCountResponse,
} from '../api/client'
import { toast } from '../components/ui'
import {
  NOTIFICATION_POLL_INTERVAL_MS,
  markAllReadInPage,
  markItemReadInPage,
} from '../features/notifications/notification-utils'
import { LIMITS } from '../lib/utils'
import { useAuthStore } from '../store/auth'

type NotificationPages = InfiniteData<NotificationListResponse, string | undefined>

export const notificationKeys = {
  unread: (userId: string | null) => ['unread-notifications', userId] as const,
  all: (userId: string | null) => ['notifications', userId] as const,
  dropdown: (userId: string | null) => ['notifications', userId, 'dropdown'] as const,
  list: (userId: string | null, status: 'ALL' | 'UNREAD', size: number) =>
    ['notifications', userId, 'list', status, size] as const,
}

function useNotificationEligibility() {
  const user = useAuthStore((state) => state.currentUser)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const userId = user?.id ?? null
  // BR-03 / NFR-05.6: ADMIN không sử dụng API thông báo cá nhân (403 ROLE_NOT_ALLOWED).
  const canPoll = Boolean(isAuthenticated && user && user.status === 'ACTIVE' && user.role !== 'ADMIN')
  return { userId, canPoll }
}

export function useUnreadNotificationCount() {
  const queryClient = useQueryClient()
  const { userId, canPoll } = useNotificationEligibility()
  const previousCountRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    previousCountRef.current = undefined
  }, [userId])

  const query = useQuery<UnreadNotificationCountResponse>({
    queryKey: notificationKeys.unread(userId),
    queryFn: () => apiClient.getUnreadNotificationCount(),
    refetchInterval: NOTIFICATION_POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
    enabled: canPoll,
  })

  const unreadCount = query.data?.unreadCount
  useEffect(() => {
    if (unreadCount === undefined) return
    if (previousCountRef.current !== undefined && previousCountRef.current !== unreadCount) {
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all(userId) })
    }
    previousCountRef.current = unreadCount
  }, [unreadCount, queryClient, userId])

  return query
}

export function useNotificationDropdown(open: boolean) {
  const { userId, canPoll } = useNotificationEligibility()
  return useQuery<NotificationListResponse>({
    queryKey: notificationKeys.dropdown(userId),
    queryFn: () => apiClient.listNotifications({ size: 5, status: 'ALL' }),
    enabled: canPoll && open,
    staleTime: 10_000,
  })
}

export function useInfiniteNotifications(status: 'ALL' | 'UNREAD', size = LIMITS.pageSize) {
  const { userId, canPoll } = useNotificationEligibility()
  return useInfiniteQuery<NotificationListResponse, Error, NotificationPages, readonly unknown[], string | undefined>({
    queryKey: notificationKeys.list(userId, status, size),
    initialPageParam: undefined,
    queryFn: ({ pageParam }) =>
      apiClient.listNotifications({
        status,
        cursor: pageParam,
        size,
      }),
    getNextPageParam: (lastPage) => (lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined),
    enabled: canPoll,
  })
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.currentUser?.id ?? null)

  return useMutation({
    mutationFn: (notificationId: string) => apiClient.markNotificationAsRead(notificationId),
    onMutate: async (notificationId) => {
      const nowIso = new Date().toISOString()
      let wasUnread = false

      const dropdown = queryClient.getQueryData<NotificationListResponse>(notificationKeys.dropdown(userId))
      if (dropdown?.items.some((item) => item.id === notificationId && item.status === 'UNREAD')) {
        wasUnread = true
      }

      if (!wasUnread) {
        const listQueries = queryClient.getQueriesData<NotificationPages>({
          queryKey: [...notificationKeys.all(userId), 'list'],
        })
        for (const [, data] of listQueries) {
          if (data?.pages.some((page) => page.items.some((item) => item.id === notificationId && item.status === 'UNREAD'))) {
            wasUnread = true
            break
          }
        }
      }

      queryClient.setQueryData<NotificationListResponse>(notificationKeys.dropdown(userId), (prev) =>
        prev ? markItemReadInPage(prev, notificationId, nowIso, false) : prev,
      )

      const listQueries = queryClient.getQueriesData<NotificationPages>({
        queryKey: [...notificationKeys.all(userId), 'list'],
      })
      for (const [key, prev] of listQueries) {
        if (!prev) continue
        const isUnreadTab = key[3] === 'UNREAD'
        queryClient.setQueryData<NotificationPages>(key, {
          ...prev,
          pages: prev.pages.map((page) => markItemReadInPage(page, notificationId, nowIso, isUnreadTab)),
        })
      }

      if (wasUnread) {
        queryClient.setQueryData<UnreadNotificationCountResponse>(notificationKeys.unread(userId), (prev) =>
          prev ? { unreadCount: Math.max(0, prev.unreadCount - 1) } : prev,
        )
      }
    },
    onSettled: () => {
      if (useAuthStore.getState().currentUser?.id !== userId) return
      void queryClient.invalidateQueries({ queryKey: notificationKeys.unread(userId) })
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all(userId) })
    },
  })
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.currentUser?.id ?? null)

  return useMutation({
    mutationFn: () => apiClient.markAllNotificationsAsRead(),
    onSuccess: (result) => {
      if (useAuthStore.getState().currentUser?.id !== userId) return
      const readAt = result.readAt || new Date().toISOString()

      queryClient.setQueryData<UnreadNotificationCountResponse>(notificationKeys.unread(userId), { unreadCount: 0 })
      queryClient.setQueryData<NotificationListResponse>(notificationKeys.dropdown(userId), (prev) =>
        prev ? markAllReadInPage(prev, readAt, false) : prev,
      )

      const listQueries = queryClient.getQueriesData<NotificationPages>({
        queryKey: [...notificationKeys.all(userId), 'list'],
      })
      for (const [key, prev] of listQueries) {
        if (!prev) continue
        const isUnreadTab = key[3] === 'UNREAD'
        queryClient.setQueryData<NotificationPages>(key, {
          ...prev,
          pages: isUnreadTab
            ? prev.pages.slice(0, 1).map((page) => markAllReadInPage(page, readAt, true))
            : prev.pages.map((page) => markAllReadInPage(page, readAt, false)),
          pageParams: isUnreadTab ? prev.pageParams.slice(0, 1) : prev.pageParams,
        })
      }

      toast.success('Đã đánh dấu tất cả là đã đọc')
      void queryClient.invalidateQueries({ queryKey: notificationKeys.unread(userId) })
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all(userId) })
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không thể đánh dấu tất cả là đã đọc.')
    },
  })
}
