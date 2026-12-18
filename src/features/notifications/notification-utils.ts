import type { NotificationDto, NotificationListResponse } from '../../api/client'

export const NOTIFICATION_POLL_INTERVAL_MS = 35_000

export function formatUnreadBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return ''
  return count > 99 ? '99+' : String(count)
}

export function resolveNotificationTarget(
  notification: Pick<NotificationDto, 'type' | 'target'>,
  currentUserId?: string | null,
): { available: boolean; path: string | null } {
  const { target } = notification
  if (!target.contentAvailable) {
    return { available: false, path: null }
  }

  switch (target.targetType) {
    case 'QUESTION':
      return { available: true, path: `/questions/${target.targetId}` }
    case 'ARTICLE':
      return { available: true, path: `/articles/${target.targetId}` }
    case 'COMMENT':
      if (target.rootType === 'QUESTION' && target.rootId) {
        return { available: true, path: `/questions/${target.rootId}#comment-${target.targetId}` }
      }
      if (target.rootType === 'ARTICLE' && target.rootId) {
        return { available: true, path: `/articles/${target.rootId}#comment-${target.targetId}` }
      }
      return { available: true, path: null }
    case 'VERIFICATION':
      return { available: true, path: '/doctor-verification/status' }
    case 'ACCOUNT':
      if (currentUserId && target.targetId === currentUserId) {
        return { available: true, path: '/profile' }
      }
      return { available: true, path: null }
    default:
      return { available: true, path: null }
  }
}

export function markItemReadInPage(
  page: NotificationListResponse,
  notificationId: string,
  readAt: string,
  removeIfUnreadFilter: boolean,
): NotificationListResponse {
  if (removeIfUnreadFilter) {
    const nextItems = page.items.filter((item) => item.id !== notificationId)
    return nextItems.length === page.items.length ? page : { ...page, items: nextItems }
  }

  let changed = false
  const nextItems = page.items.map((item) => {
    if (item.id !== notificationId || item.status === 'READ') return item
    changed = true
    return { ...item, status: 'READ' as const, readAt: item.readAt ?? readAt }
  })
  return changed ? { ...page, items: nextItems } : page
}

export function markAllReadInPage(
  page: NotificationListResponse,
  readAt: string,
  clearItems: boolean,
): NotificationListResponse {
  if (clearItems) {
    return page.items.length === 0 ? page : { ...page, items: [], hasMore: false, nextCursor: null }
  }

  let changed = false
  const nextItems = page.items.map((item) => {
    if (item.status === 'READ') return item
    changed = true
    return { ...item, status: 'READ' as const, readAt: item.readAt ?? readAt }
  })
  return changed ? { ...page, items: nextItems } : page
}
