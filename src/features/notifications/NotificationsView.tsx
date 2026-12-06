import { BellOff, CheckCheck } from 'lucide-react'
import { useState } from 'react'
import { Button, EmptyState, SkeletonList, Tabs, toast, useFakeLoading } from '../../components/ui'
import { api, unreadCount, useCurrentUser, useDb } from '../../mock/store'
import { NotificationItem } from './NotificationItem'

const PAGE = 20

export function NotificationsView() {
  const db = useDb()
  const me = useCurrentUser()
  const [tab, setTab] = useState<'all' | 'unread'>('all')
  const [shown, setShown] = useState(PAGE)
  const loading = useFakeLoading(tab)
  const mine = db.notifications.filter((n) => n.accountId === me?.id)
  const list = tab === 'all' ? mine : mine.filter((n) => !n.read)
  const unread = unreadCount(db, me)
  return (
    <div className="mx-auto max-w-[845px]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h2 text-primary-900 md:text-h1">Trung tâm thông báo</h1>
        <Button variant="outline" icon={<CheckCheck className="size-4" />} disabled={unread === 0} onClick={() => { api.markAllRead(); toast.success('Đã đánh dấu tất cả là đã đọc') }}>Đánh dấu tất cả là đã đọc</Button>
      </div>
      <Tabs value={tab} onChange={(value) => setTab(value as 'all' | 'unread')} items={[{ value: 'all', label: 'Tất cả' }, { value: 'unread', label: 'Chưa đọc', count: unread }]} className="[&>button]:flex-1 md:[&>button]:flex-none" />
      <div className="mt-4">
        {loading ? <SkeletonList count={4} /> : list.length === 0 ? (
          <EmptyState icon={<BellOff />} title={tab === 'all' ? 'Bạn chưa có thông báo nào' : 'Bạn đã đọc hết mọi thông báo'} />
        ) : (
          <>
            <ul className="divide-y divide-neutral-200 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm">
              {list.slice(0, shown).map((n) => <NotificationItem key={n.id} n={n} />)}
            </ul>
            {list.length > shown && <div className="mt-4 text-center"><Button variant="outline" onClick={() => setShown((s) => s + PAGE)}>Tải thêm thông báo</Button></div>}
          </>
        )}
      </div>
    </div>
  )
}
