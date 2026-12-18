import type { AuditEntry } from '../api/admin'

export type AuditFilters = { actor: string; action: string; target: string; from: string; to: string }

export function actorName(entry: AuditEntry) {
  if (entry.actorUsername) return '@' + entry.actorUsername
  return entry.actorId ? 'Tài khoản đã xoá' : 'Hệ thống'
}

export function hasReversedAuditRange(filters: AuditFilters) {
  return !!filters.from && !!filters.to && filters.from > filters.to
}

export function filterAuditLogs(entries: AuditEntry[], filters: AuditFilters) {
  const actor = filters.actor.trim().toLowerCase()
  const action = filters.action.trim().toUpperCase()
  const target = filters.target.trim().toUpperCase()
  const start = filters.from ? Date.parse(filters.from + 'T00:00:00+07:00') : -Infinity
  const end = filters.to ? Date.parse(filters.to + 'T00:00:00+07:00') + 86_400_000 : Infinity
  if (hasReversedAuditRange(filters)) return []
  const seen = new Set<string>()
  return entries.filter((entry) => {
    // Các bản ghi vừa thêm có thể đẩy dòng cuối sang trang kế tiếp.
    if (seen.has(entry.id)) return false
    seen.add(entry.id)
    const timestamp = Date.parse(entry.createdAt)
    return timestamp >= start && timestamp < end &&
      (actorName(entry).toLowerCase().includes(actor) || entry.actorId?.toLowerCase().includes(actor)) &&
      (!action || entry.action.toUpperCase() === action) && (!target || entry.targetType.toUpperCase() === target)
  })
}
