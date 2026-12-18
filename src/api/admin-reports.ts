import { apiRequest } from './client'
import type { components, operations } from './generated'

type Schemas = components['schemas']
export type ReportStatus = Schemas['ReportStatus']
export type ReportTargetType = Schemas['ReportTargetType']
export type ReportDetail = Schemas['ReportDetail']
export type ReportFilters = NonNullable<operations['listReports']['parameters']['query']>
export type ReportAction = 'review' | 'resolve' | 'reject' | 'reopen'
export type ContentType = Schemas['ContentType']
type ReportPage = Omit<Schemas['ReportPage'], 'items'> & { items: Schemas['ReportSummary'][] }

export function listReports(params: ReportFilters, signal: AbortSignal) {
  return apiRequest<ReportPage>({ method: 'GET', url: '/admin/reports', params, signal })
}

export function getReport(id: string, signal: AbortSignal) {
  return apiRequest<ReportDetail>({ method: 'GET', url: `/admin/reports/${id}`, signal })
}

export function getReportedImages(id: string, signal: AbortSignal) {
  return apiRequest<Schemas['ReportedImagesResponse']>({ method: 'GET', url: `/admin/reports/${id}/images`, signal })
}

export function transitionReport({ id, action }: { id: string; action: ReportAction }) {
  return apiRequest<Schemas['ReportTransitionResponse']>({ method: 'POST', url: `/admin/reports/${id}/${action}` })
}

export function removeContent(data: Schemas['ContentRemovalRequest']) {
  return apiRequest<Schemas['ContentRemovalResponse']>({ method: 'POST', url: '/admin/content-removals', data })
}
