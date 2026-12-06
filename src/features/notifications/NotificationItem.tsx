import { Flag, MessageSquare, ShieldCheck, type LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from '../../components/ui'
import { cn, timeAgo } from '../../lib/utils'
import { api, useDb } from '../../mock/store'
import type { Notification, NotificationType } from '../../types'

const ICON: Record<NotificationType, LucideIcon> = {
  COMMENT_ON_QUESTION: MessageSquare,
  COMMENT_ON_ARTICLE: MessageSquare,
  COMMENT_REPLY: MessageSquare,
  VERIFICATION_APPROVED: ShieldCheck,
  VERIFICATION_REJECTED: ShieldCheck,
  VERIFICATION_REVOKED: ShieldCheck,
  REPORT_CREATED: Flag,
  REPORT_RESOLVED: Flag,
  REPORT_REJECTED: Flag,
  REPORT_REOPENED: Flag,
  REPORT_AGAINST_YOU_RESOLVED: Flag,
}

/** UC-NTF-004: bấm vào thì đánh dấu đã đọc trước, rồi mới điều hướng; đích đã xoá thì báo và không điều hướng. */
export function NotificationItem({ n, onNavigate }: { n: Notification; onNavigate?: () => void }) {
  const db = useDb()
  const navigate = useNavigate()
  const Icon = ICON[n.type]
  const open = () => {
    api.markRead(n.id)
    const match = n.link.match(/^\/(questions|articles)\/(.+)$/)
    if (match && db.posts.find((p) => p.id === match[2])?.status !== 'ACTIVE') {
      toast.warning('Nội dung liên quan đã bị xoá hoặc không còn khả dụng')
      return
    }
    onNavigate?.()
    if (n.link !== '/notifications') navigate(n.link)
  }
  return (
    <li>
      <button type="button" onClick={open} className={cn('flex w-full gap-3 p-4 text-left transition-colors duration-150 hover:bg-neutral-100', !n.read && 'bg-primary-50')}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-100 text-primary-700"><Icon className="size-5" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className={cn('line-clamp-2 text-body-md text-neutral-900', !n.read && 'font-semibold')}>{n.title}</span>
          <span className="mt-1 line-clamp-2 text-body-md text-neutral-700">{n.excerpt}</span>
          <span className="mt-1 block text-caption text-neutral-700">{timeAgo(n.createdAt)}</span>
        </span>
        {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary-500" aria-label="Chưa đọc" />}
      </button>
    </li>
  )
}
