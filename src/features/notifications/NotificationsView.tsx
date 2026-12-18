import { BellOff, CheckCheck } from 'lucide-react'
import { useState } from 'react'
import { Button, EmptyState, ErrorBanner, SkeletonList, Tabs } from '../../components/ui'
import {
  useInfiniteNotifications,
  useMarkAllNotificationsRead,
  useUnreadNotificationCount,
} from '../../hooks/useNotifications'
import { dedupeById } from '../../hooks/useTags'
import { NotificationItem } from './NotificationItem'

export function NotificationsView() {
  const [tab, setTab] = useState<'ALL' | 'UNREAD'>('ALL')
  const unreadQuery = useUnreadNotificationCount()
  const listQuery = useInfiniteNotifications(tab)
  const markAllRead = useMarkAllNotificationsRead()

  const items = dedupeById(listQuery.data?.pages.flatMap((page) => page.items) ?? [])
  const unread = unreadQuery.data?.unreadCount ?? 0

  return (
    <div className="mx-auto max-w-[845px]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h2 text-primary-900 md:text-h1">Trung tâm thông báo</h1>
        <Button
          variant="outline"
          icon={<CheckCheck className="size-4" />}
          loading={markAllRead.isPending}
          disabled={unread === 0 || markAllRead.isPending}
          onClick={() => markAllRead.mutate()}
        >
          Đánh dấu tất cả đã đọc
        </Button>
      </div>

      <Tabs
        value={tab}
        onChange={(value) => setTab(value as 'ALL' | 'UNREAD')}
        items={[
          { value: 'ALL', label: 'Tất cả' },
          { value: 'UNREAD', label: 'Chưa đọc', count: unread },
        ]}
        className="[&>button]:flex-1 md:[&>button]:flex-none"
      />

      <p className="sr-only" role="status" aria-live="polite">
        {listQuery.isLoading
          ? 'Đang tải danh sách thông báo.'
          : `Đang hiển thị ${items.length} thông báo, ${unread} thông báo chưa đọc.`}
      </p>

      <div className="mt-4">
        {listQuery.isLoading ? (
          <SkeletonList count={4} />
        ) : listQuery.isError && items.length === 0 ? (
          <ErrorBanner
            message={listQuery.error.message || 'Không tải được danh sách thông báo.'}
            onRetry={() => void listQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<BellOff />}
            title={tab === 'ALL' ? 'Bạn chưa có thông báo nào' : 'Bạn đã đọc hết mọi thông báo'}
            description={
              tab === 'ALL'
                ? 'Thông báo về bình luận, xác minh bác sĩ và báo cáo sẽ hiển thị tại đây.'
                : 'Chuyển sang tab Tất cả để xem lại các thông báo trước đó.'
            }
          />
        ) : (
          <>
            <ul className="divide-y divide-neutral-200 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm">
              {items.map((n) => (
                <NotificationItem key={n.id} n={n} />
              ))}
            </ul>
            {listQuery.hasNextPage && (
              <div className="mt-4 text-center">
                {listQuery.isFetchNextPageError ? (
                  <ErrorBanner
                    message="Không tải thêm được thông báo."
                    onRetry={() => void listQuery.fetchNextPage()}
                  />
                ) : (
                  <Button
                    variant="outline"
                    loading={listQuery.isFetchingNextPage}
                    onClick={() => void listQuery.fetchNextPage()}
                  >
                    {listQuery.isFetchingNextPage ? 'Đang tải…' : 'Tải thêm thông báo'}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
