import { Flag, MessageSquare, ShieldCheck, type LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router'
import type { NotificationDto, NotificationTypeDto } from '../../api/client'
import { toast } from '../../components/ui'
import { useMarkNotificationRead } from '../../hooks/useNotifications'
import { cn, formatDateTime, timeAgo } from '../../lib/utils'
import { useAuthStore } from '../../store/auth'
import { resolveNotificationTarget } from './notification-utils'

const ICON: Record<NotificationTypeDto, LucideIcon> = {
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

const ICON_TONE: Record<NotificationTypeDto, string> = {
  COMMENT_ON_QUESTION: 'bg-primary-100 text-primary-700',
  COMMENT_ON_ARTICLE: 'bg-teal-100 text-teal-800',
  COMMENT_REPLY: 'bg-primary-100 text-primary-700',
  VERIFICATION_APPROVED: 'bg-success-100 text-success-700',
  VERIFICATION_REJECTED: 'bg-danger-100 text-danger-700',
  VERIFICATION_REVOKED: 'bg-warning-100 text-warning-700',
  REPORT_CREATED: 'bg-neutral-100 text-neutral-700',
  REPORT_RESOLVED: 'bg-success-100 text-success-700',
  REPORT_REJECTED: 'bg-neutral-100 text-neutral-700',
  REPORT_REOPENED: 'bg-warning-100 text-warning-700',
  REPORT_AGAINST_YOU_RESOLVED: 'bg-danger-100 text-danger-700',
}

/** UC-NTF-004: đánh dấu đã đọc khi bấm vào thông báo, rồi mới điều hướng; đích đã xoá thì báo và không điều hướng. */
export function NotificationItem({ n, onNavigate }: { n: NotificationDto; onNavigate?: () => void }) {
  const navigate = useNavigate()
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? null)
  const markRead = useMarkNotificationRead()
  const Icon = ICON[n.type]
  const unread = n.status === 'UNREAD'

  const open = () => {
    if (unread) {
      markRead.mutate(n.id, {
        onError: (err) => {
          toast.error(err instanceof Error ? err.message : 'Không thể đánh dấu thông báo đã đọc.')
        },
      })
    }

    const target = resolveNotificationTarget(n, currentUserId)
    if (!target.available) {
      toast.warning('Nội dung liên quan đã bị xoá hoặc không còn khả dụng')
      return
    }

    onNavigate?.()
    if (target.path) {
      navigate(target.path)
    }
  }

  return (
    <li>
      <button
        type="button"
        onClick={open}
        className={cn(
          'flex min-h-16 w-full items-start gap-3 p-4 text-left transition-colors duration-150 hover:bg-neutral-100',
          unread && 'bg-primary-50',
        )}
      >
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', ICON_TONE[n.type])}>
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('line-clamp-2 break-words text-body-md text-neutral-900', unread && 'font-semibold')}>
            {n.title}
          </span>
          <span className="mt-1 line-clamp-2 break-words text-body-md text-neutral-700">{n.summary}</span>
          <time
            dateTime={n.createdAt}
            title={formatDateTime(n.createdAt)}
            className="mt-1 block text-caption text-neutral-700"
          >
            {timeAgo(n.createdAt)}
          </time>
        </span>
        {unread && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-primary-500" aria-label="Chưa đọc" />}
      </button>
    </li>
  )
}
