import { getReport, getReportedImages, listReports, removeContent, transitionReport, type ReportFilters } from '../api/admin-reports'
import { useAdminMutation, useAdminQuery } from './use-admin'

export function useReportQueue(filters: ReportFilters) {
  return useAdminQuery(['reports', filters], (signal) => listReports(filters, signal))
}

export function useReportDetail(id: string) {
  return useAdminQuery(['report', id], (signal) => getReport(id, signal))
}

export function useReportedImages(id: string) {
  return useAdminQuery(['report', id, 'images'], (signal) => getReportedImages(id, signal))
}

export function useReportTransition() {
  return useAdminMutation(transitionReport)
}

export function useContentRemoval() {
  return useAdminMutation(removeContent, [
    ['article'], ['articles'], ['question'], ['questions'], ['comments'], ['comment-replies'],
    ['revisions'], ['tags'], ['tag-contents'], ['bookmarks'], ['global-search'], ['doctor-articles'],
  ])
}
