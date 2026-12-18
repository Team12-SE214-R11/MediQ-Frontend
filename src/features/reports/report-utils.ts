import { HttpApiError, type ApiReportTargetType } from '../../api/client'
import { LIMITS } from '../../lib/utils'

export const REPORT_REASONS = [
  'Spam / Quảng cáo',
  'Sai lệch y khoa nguy hiểm',
  'Xúc phạm / Quấy rối',
  'Khác',
] as const

export type LegacyOrApiReportTargetType = ApiReportTargetType | 'question' | 'article' | 'comment' | 'account'

export function normalizeReportTargetType(targetType: LegacyOrApiReportTargetType): ApiReportTargetType {
  switch (targetType) {
    case 'question':
    case 'QUESTION':
      return 'QUESTION'
    case 'article':
    case 'ARTICLE':
      return 'ARTICLE'
    case 'comment':
    case 'COMMENT':
      return 'COMMENT'
    case 'account':
    case 'ACCOUNT':
      return 'ACCOUNT'
  }
}

export function composeReportReason(category: string, details: string): { reason: string; error: string | null } {
  const trimmedCategory = category.trim() || REPORT_REASONS[0]
  const trimmedDetails = details.trim()
  if (trimmedCategory === 'Khác' && !trimmedDetails) {
    return { reason: '', error: 'Vui lòng mô tả chi tiết lý do vi phạm.' }
  }
  const composed = trimmedDetails ? `[${trimmedCategory}] ${trimmedDetails}` : trimmedCategory
  if (composed.length > LIMITS.reason) {
    return {
      reason: composed,
      error: `Lý do báo cáo tối đa ${LIMITS.reason.toLocaleString('vi-VN')} ký tự.`,
    }
  }
  return { reason: composed, error: null }
}

export function mapReportError(error: unknown): { banner: string | null; reasonError: string | null } {
  if (error instanceof HttpApiError) {
    if (error.status === 422) {
      const reasonError = error.fieldError('reason') ?? null
      return {
        reasonError,
        banner: reasonError ? null : (error.message || 'Thông tin báo cáo không hợp lệ.'),
      }
    }
    if (error.status === 409) {
      return {
        reasonError: null,
        banner: error.message || 'Bạn đã gửi báo cáo cho nội dung này và đang chờ Ban Quản trị xử lý.',
      }
    }
    if (error.status === 403) {
      return {
        reasonError: null,
        banner: error.message || 'Bạn không có quyền báo cáo nội dung hoặc tài khoản này.',
      }
    }
    if (error.status === 404) {
      return {
        reasonError: null,
        banner: error.message || 'Nội dung hoặc tài khoản này đã bị xoá hoặc không còn tồn tại.',
      }
    }
    return {
      reasonError: null,
      banner: error.message || 'Không thể gửi báo cáo. Vui lòng thử lại.',
    }
  }
  return {
    reasonError: null,
    banner: error instanceof Error ? error.message : 'Không thể gửi báo cáo. Vui lòng thử lại.',
  }
}
