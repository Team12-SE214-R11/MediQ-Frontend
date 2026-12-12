import { apiRequest } from './client'
import type { ArticleFeedResponse } from './client'
import type { components, operations } from './generated'

export type DoctorProfile = components['schemas']['DoctorProfile']
export type PublicProfile = components['schemas']['PublicProfile']
export type VisibilityRequest = components['schemas']['VisibilityRequest']
type VisibilityResult = operations['setDoctorProfileVisibility']['responses'][200]['content']['application/json']

export const doctorApi = {
  getUser: (userId: string, signal?: AbortSignal) => apiRequest<PublicProfile>({
    method: 'GET', url: `/users/${encodeURIComponent(userId)}`, signal,
  }),
  getProfile: (userId: string, signal?: AbortSignal) => apiRequest<DoctorProfile>({
    method: 'GET', url: `/doctors/${encodeURIComponent(userId)}`, signal,
  }),
  listArticles: (userId: string, cursor?: string, signal?: AbortSignal) => apiRequest<ArticleFeedResponse>({
    method: 'GET', url: `/doctors/${encodeURIComponent(userId)}/articles`, params: { cursor }, signal,
  }),
  setVisibility: (input: VisibilityRequest) => apiRequest<VisibilityResult>({
    method: 'PUT', url: '/doctors/me/visibility', data: input,
  }),
}
