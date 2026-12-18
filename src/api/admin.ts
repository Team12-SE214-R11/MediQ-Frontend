import { apiRequest } from './client'
import type { components, operations } from './generated'

export type Dashboard = components['schemas']['DashboardResponse']
export type AuditEntry = components['schemas']['AuditLogSummary']
type AuditPage = Omit<components['schemas']['AuditLogPage'], 'items'> & { items: AuditEntry[] }
type AuditParams = NonNullable<operations['listAuditLogs']['parameters']['query']>

export function getDashboard(signal: AbortSignal) {
  return apiRequest<Dashboard>({ method: 'GET', url: '/admin/dashboard', signal })
}

export function getAuditLogs(params: AuditParams, signal: AbortSignal) {
  return apiRequest<AuditPage>({ method: 'GET', url: '/admin/audit-logs', params, signal })
}
