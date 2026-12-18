import { apiRequest, type LicenseFileDto } from './client'
import type { components, operations } from './generated'
import { LIMITS } from '../lib/utils'

export type VerificationFilters = NonNullable<operations['listAdminVerificationRequests']['parameters']['query']>
export type VerificationDetail = components['schemas']['AdminVerificationDetail']
export type ReviewInput = { action: 'approve' | 'reopen' } | ({ action: 'reject' | 'revoke' } & components['schemas']['ReviewReason'])
type ReviewResult = components['schemas']['ReviewDecision'] | components['schemas']['ReopenResult']

const QUEUE = '/admin/verification-requests'
const detailUrl = (id: string) => `${QUEUE}/${encodeURIComponent(id)}`

export const verificationAdminApi = {
  list: (params: VerificationFilters, signal: AbortSignal) =>
    apiRequest<components['schemas']['AdminVerificationPage']>({ method: 'GET', url: QUEUE, params, signal }),
  detail: (id: string, signal: AbortSignal) =>
    apiRequest<VerificationDetail>({ method: 'GET', url: detailUrl(id), signal }),
  history: (accountId: string, page: number, signal: AbortSignal) =>
    apiRequest<components['schemas']['VerificationHistoryPage']>({
      method: 'GET', url: '/verification-requests/history', params: { accountId, page, size: LIMITS.pageSize }, signal,
    }),
  review: (id: string, input: ReviewInput) => {
    const url = `${detailUrl(id)}/${input.action}`
    if (!('reason' in input)) return apiRequest<ReviewResult>({ method: 'POST', url })
    const reason = input.reason.trim()
    if (!reason || reason.length > LIMITS.reason) throw new Error('Vui lòng nhập lý do từ 1 đến 1.000 ký tự.')
    return apiRequest<ReviewResult>({ method: 'POST', url, data: { reason } })
  },
}

// Only same-origin application URLs may receive the session bearer token.
export async function certificateSource(file: LicenseFileDto, signal: AbortSignal) {
  if (file.purgedAt || !file.downloadUrl || !file.downloadUrlExpiresAt || !(Date.parse(file.downloadUrlExpiresAt) > Date.now())) {
    throw new Error('Liên kết minh chứng không còn hiệu lực.')
  }
  const url = new URL(file.downloadUrl, window.location.origin)
  if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)) throw new Error('Liên kết không hợp lệ.')
  if (url.origin !== window.location.origin) {
    if (url.protocol !== 'https:') throw new Error('Liên kết không an toàn.')
    return url.href
  }
  const image = await apiRequest<Blob>({ method: 'GET', url: url.href, baseURL: '', responseType: 'blob', signal })
  return URL.createObjectURL(image)
}
