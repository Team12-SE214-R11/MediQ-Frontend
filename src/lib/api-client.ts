import axios, { AxiosError, type AxiosProgressEvent, type AxiosRequestConfig, type AxiosResponse } from 'axios'
import type { components, operations } from '../api/generated'
import { clearRemoteSession } from '../mock/store'
import { useAuthStore } from '../store/auth'

export type ApiErrorDetail = { field?: string; code: string; message: string }

export class HttpApiError extends Error {
  status: number
  code: string
  errors: ApiErrorDetail[]
  topCode?: string
  details?: Record<string, unknown> | null

  constructor(
    status: number,
    message: string,
    code = 'REQUEST_FAILED',
    errors: ApiErrorDetail[] = [],
    topCode?: string,
    details?: Record<string, unknown> | null,
  ) {
    super(message)
    this.name = 'HttpApiError'
    this.status = status
    this.code = code
    this.errors = errors
    this.topCode = topCode ?? code
    this.details = details ?? null
  }

  fieldError(field: string) {
    return this.errors.find((error) => error.field === field)?.message
  }
}

type ErrorBody = { code?: string; message?: string; errors?: ApiErrorDetail[] | null; details?: Record<string, unknown> | null }
type SessionResponse = components['schemas']['SessionResponse']
type SessionRequestConfig = AxiosRequestConfig & { _retry?: boolean; skipAuthRefresh?: boolean; _sessionVersion?: number }
type PendingTwoFactorResponse = components['schemas']['PendingTwoFactorResponse']
export type PublicProfile = components['schemas']['PublicProfile']
export type AdminProfile = components['schemas']['AdminProfile']
export type PasskeySummary = components['schemas']['PasskeySummary']
export type RegisterPasskeyOptions = components['schemas']['RegisterPasskeyOptions']
export type AttestationCredential = components['schemas']['AttestationCredential']
export type TwoFactorResponse =
  | { action: 'SETUP'; twoFactorEnabled: false; secret: string; otpauthUri: string }
  | { action: 'SETUP'; twoFactorEnabled: true; message: string }
  | { action: 'ENABLE'; twoFactorEnabled: true; message: string }
  | { action: 'DISABLE'; twoFactorEnabled: false; message: string }
export type SessionResult = SessionResponse | PendingTwoFactorResponse

// openapi-typescript intersects `allOf: [CursorPaginationResponse | PaginationResponse, { items: Item[] }]`
// with `items: Record<string, never>[]`. Strip the string/number index signature from each item and
// replace `items` so pages and mutations share the exact OpenAPI item shape without `Record<string, never>`.
type CleanItem<T> = {
  [K in keyof T as string extends K ? never : number extends K ? never : symbol extends K ? never : K]: T[K]
}
type CleanPage<T extends { items: unknown[] }> = Omit<T, 'items'> & {
  items: Array<CleanItem<T['items'][number]>>
}

export type AuthorSummary = components['schemas']['AuthorSummary']
export type TagSummary = components['schemas']['TagSummary']
export type ImageInfo = components['schemas']['ImageInfo']
export type QuestionFeedResponse = CleanPage<operations['listQuestions']['responses'][200]['content']['application/json']>
export type QuestionFeedItem = QuestionFeedResponse['items'][number]
export type QuestionDetail = operations['getQuestionById']['responses'][200]['content']['application/json']
export type ArticleFeedResponse = CleanPage<operations['listArticles']['responses'][200]['content']['application/json']>
export type DoctorArticlePage = CleanPage<operations['listDoctorArticles']['responses'][200]['content']['application/json']>
export type ArticleFeedItem = ArticleFeedResponse['items'][number]
export type ArticleDetail = operations['getArticleById']['responses'][200]['content']['application/json']
export type TagListResponse = CleanPage<operations['listTags']['responses'][200]['content']['application/json']>
export type TagListItem = TagListResponse['items'][number]
export type TagContentsResponse = CleanPage<operations['getContentsByTag']['responses'][200]['content']['application/json']>
export type TagContentItem = TagContentsResponse['items'][number]
export type RevisionListResponse = CleanPage<operations['listRevisions']['responses'][200]['content']['application/json']>
export type RevisionItem = RevisionListResponse['items'][number]
export type CommentListResponse = CleanPage<operations['listRootComments']['responses'][200]['content']['application/json']>
export type CommentDto = CommentListResponse['items'][number]
export type ReplyListResponse = CleanPage<operations['listCommentReplies']['responses'][200]['content']['application/json']>
export type ReplyDto = ReplyListResponse['items'][number]
export type VoteState = 'UPVOTE' | 'DOWNVOTE' | 'NONE'
export type VoteResult = operations['voteComment']['responses'][200]['content']['application/json']
export type BookmarkToggleResult = operations['toggleBookmark']['responses'][200]['content']['application/json']
export type GlobalSearchParams = operations['globalSearch']['parameters']['query']
export type GlobalSearchResponse = CleanPage<operations['globalSearch']['responses'][200]['content']['application/json']>
export type GlobalSearchItem = GlobalSearchResponse['items'][number]
export type OwnVerificationStatus = components['schemas']['OwnVerificationStatus']
export type VerificationHistoryPage = components['schemas']['VerificationHistoryPage']
export type VerificationHistoryEntry = components['schemas']['VerificationHistoryEntry']
export type SubmissionResult = components['schemas']['SubmissionResult']
export type DoctorPublicProfile = components['schemas']['DoctorProfile']
export type LicenseFileDto = components['schemas']['LicenseFile']
export type NotificationListParams = operations['listNotifications']['parameters']['query']
export type NotificationListResponse = CleanPage<operations['listNotifications']['responses'][200]['content']['application/json']>
export type NotificationDto = NotificationListResponse['items'][number]
export type NotificationTypeDto = NotificationDto['type']
export type NotificationTargetDto = NotificationDto['target']
export type UnreadNotificationCountResponse = operations['getUnreadNotificationCount']['responses'][200]['content']['application/json']
export type MarkNotificationReadResponse = operations['markNotificationAsRead']['responses'][200]['content']['application/json']
export type MarkAllNotificationsReadResponse = operations['markAllNotificationsAsRead']['responses'][200]['content']['application/json']
export type ApiReportTargetType = components['schemas']['ReportTargetType']
export type SubmitReportInput = components['schemas']['SubmitReportRequest']
export type ReportCreated = components['schemas']['ReportCreated']

export type VerificationSubmitInput = {
  licenseNumber: string
  specialty: string
  professionalTitle: string
  workplace: string
  practiceStartYear: number
  consentAccepted: true
  certificateFiles: File[]
}

const apiBaseUrl = import.meta.env.VITE_API_URL ?? '/api/v1'
const http = axios.create({ baseURL: apiBaseUrl, withCredentials: true, headers: { 'Content-Type': 'application/json' } })

let refreshPromise: Promise<string | null> | null = null

function clearSession() {
  useAuthStore.getState().clearSession()
  clearRemoteSession()
}

export const sessionToken = {
  get: () => useAuthStore.getState().accessToken,
  set: (token: string | null) => useAuthStore.getState().setAccessToken(token),
  clear: clearSession,
}
export const sessionRole = { get: () => useAuthStore.getState().currentRole }

function applySessionToken(session: SessionResponse, preserveSessionVersion = false) {
  useAuthStore.getState().setAccessToken(session.accessToken, session.role, preserveSessionVersion)
  return session.accessToken
}

function toApiError(error: AxiosError<ErrorBody>) {
  if (!error.response) return new HttpApiError(0, 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.', 'NETWORK_ERROR')
  const body = error.response?.data
  const detail = body?.errors?.[0]
  // 422 VALIDATION_FAILED: mã thật nằm ở errors[0].code; các lỗi khác (401/403/409) dùng mã cấp trên.
  return new HttpApiError(
    error.response.status,
    detail?.message ?? body?.message ?? error.message,
    error.response.status === 422 ? detail?.code ?? body?.code : body?.code ?? detail?.code,
    body?.errors ?? [],
    body?.code,
    body?.details ?? null,
  )
}

http.interceptors.request.use((config) => {
  const { accessToken, sessionVersion } = useAuthStore.getState()
  const sessionConfig = config as SessionRequestConfig
  sessionConfig._sessionVersion = sessionVersion
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  // Let Axios/browser set the multipart boundary when sending FormData; guard typeof FormData for node:vm unit tests.
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    delete config.headers['Content-Type']
  }
  return config
})

async function refreshAccessToken() {
  if (!refreshPromise) {
    const sessionVersion = useAuthStore.getState().sessionVersion
    refreshPromise = http.post<SessionResponse>('/auth/refresh', undefined, { skipAuthRefresh: true } as AxiosRequestConfig)
      // Không khôi phục phiên cũ nếu đã đăng xuất/đăng nhập phiên khác trong lúc chờ.
      .then((response) => useAuthStore.getState().sessionVersion === sessionVersion ? applySessionToken(response.data, true) : null)
      .catch((error: unknown) => {
        if (error instanceof HttpApiError && error.status === 403 && error.code === 'ACCOUNT_SUSPENDED' && useAuthStore.getState().suspensionDetected) return null
        if (error instanceof HttpApiError && useAuthStore.getState().sessionVersion === sessionVersion && (error.status === 401 || error.status === 403)) {
          if (!(error.status === 403 && error.code === 'ACCOUNT_SUSPENDED')) clearSession()
          return null
        }
        throw error
      })
      .finally(() => { refreshPromise = null })
  }
  return refreshPromise
}

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ErrorBody>) => {
    const apiError = toApiError(error)
    const config = error.config as SessionRequestConfig | undefined
    // Phản hồi của phiên cũ không được đăng xuất hoặc khoá phiên đăng nhập mới.
    if (config?._sessionVersion !== undefined && config._sessionVersion !== useAuthStore.getState().sessionVersion) throw apiError
    if (apiError.status === 403 && apiError.code === 'ACCOUNT_SUSPENDED') {
      const suspendedUntil = apiError.details?.suspendedUntil
      useAuthStore.getState().markSuspended(typeof suspendedUntil === 'string' || suspendedUntil === null ? suspendedUntil : undefined)
      clearRemoteSession()
      throw apiError
    }
    if (apiError.status === 401 && apiError.code === 'TOKEN_REVOKED') {
      clearSession()
      throw apiError
    }
    if (error.response?.status !== 401 || !config || config._retry || config.skipAuthRefresh || config.url?.includes('/auth/refresh') || !useAuthStore.getState().accessToken) throw toApiError(error)
    config._retry = true
    if (config.headers?.Authorization !== `Bearer ${useAuthStore.getState().accessToken}`) return http(config)
    if (!await refreshAccessToken()) throw toApiError(error)
    return http(config)
  },
)

async function request<T>(config: AxiosRequestConfig) {
  try {
    const response: AxiosResponse<T> = await http.request<T>(config)
    return response.data
  } catch (error) {
    if (error instanceof HttpApiError) throw error
    throw toApiError(error as AxiosError<ErrorBody>)
  }
}

export { request as apiRequest }

function makeProgressHandler(onProgress?: (percent: number) => void) {
  if (!onProgress) return undefined
  return (event: AxiosProgressEvent) => {
    if (!event.total) return
    const percent = Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100)))
    onProgress(percent)
  }
}

function buildVerificationFormData(input: VerificationSubmitInput) {
  const form = new FormData()
  form.append('licenseNumber', input.licenseNumber.trim())
  form.append('specialty', input.specialty.trim())
  form.append('professionalTitle', input.professionalTitle.trim())
  form.append('workplace', input.workplace.trim())
  form.append('practiceStartYear', String(input.practiceStartYear))
  form.append('consentAccepted', String(input.consentAccepted))
  for (const file of input.certificateFiles) {
    form.append('certificateFiles', file)
  }
  return form
}

export const apiClient = {
  register: (input: { email: string; username: string; displayName: string; password: string }) => request<components['schemas']['MessageResponse']>({ method: 'POST', url: '/auth/register', data: input }),
  verifyEmail: (token: string) => request<components['schemas']['MessageResponse']>({ method: 'POST', url: '/auth/verify-email', data: { token } }),
  resendVerification: (email: string) => request<components['schemas']['MessageResponse']>({ method: 'POST', url: '/auth/resend-verification', data: { email } }),
  login: async (email: string, password: string) => {
    const result = await request<SessionResult>({ method: 'POST', url: '/auth/login', data: { email, password } })
    if ('accessToken' in result) applySessionToken(result)
    return result
  },
  verifyTwoFactor: async (challengeToken: string, totpCode: string) => {
    const result = await request<SessionResponse>({ method: 'POST', url: '/auth/2fa/verify', data: { challengeToken, totpCode } })
    applySessionToken(result)
    return result
  },
  forgotPassword: (email: string) => request<components['schemas']['MessageResponse']>({ method: 'POST', url: '/auth/forgot-password', data: { email } }),
  resetPassword: (token: string, newPassword: string) => request<components['schemas']['MessageResponse']>({ method: 'POST', url: '/auth/reset-password', data: { token, newPassword } }),
  logout: async () => {
    try { await request<void>({ method: 'POST', url: '/auth/logout', skipAuthRefresh: true } as AxiosRequestConfig) } finally { clearSession() }
  },
  refresh: async () => {
    const token = await refreshAccessToken()
    return token
  },
  getMe: () => request<PublicProfile>({ method: 'GET', url: '/users/me' }),
  getAdminMe: () => request<AdminProfile>({ method: 'GET', url: '/admin/me' }),
  updateMe: (input: { displayName: string; bio?: string }) => request<PublicProfile>({ method: 'PATCH', url: '/users/me', data: input }),
  uploadAvatar: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<{ imageId: string; originalUrl: string; displayUrl: string; thumbnailUrl: string }>({ method: 'PUT', url: '/users/me/avatar', data: form, headers: { 'Content-Type': 'multipart/form-data' } })
  },
  deleteAvatar: () => request<void>({ method: 'DELETE', url: '/users/me/avatar' }),
  changePassword: (currentPassword: string, newPassword: string) => request<void>({ method: 'PUT', url: '/auth/password', data: { currentPassword, newPassword } }),
  setupTwoFactor: (input: { action: 'SETUP' } | { action: 'ENABLE' | 'DISABLE'; currentPassword: string; totpCode: string }) => request<TwoFactorResponse>({ method: 'PUT', url: '/auth/2fa', data: input }),
  deleteAccount: (password: string) => request<void>({ method: 'DELETE', url: '/users/me', data: { password } }),
  listPasskeys: () => request<{ data: PasskeySummary[] }>({ method: 'GET', url: '/auth/passkeys' }),
  renamePasskey: (id: string, name: string) => request<PasskeySummary>({ method: 'PATCH', url: `/auth/passkeys/${encodeURIComponent(id)}`, data: { name } }),
  deletePasskey: (id: string) => request<void>({ method: 'DELETE', url: `/auth/passkeys/${encodeURIComponent(id)}` }),
  passkeyChallenge: () => request<components['schemas']['LoginPasskeyOptions']>({ method: 'POST', url: '/auth/passkey/challenge', data: { purpose: 'LOGIN' } }),
  passkeyRegistrationChallenge: () => request<RegisterPasskeyOptions>({ method: 'POST', url: '/auth/passkey/challenge', data: { purpose: 'REGISTER' } }),
  registerPasskey: (challenge: string, credential: AttestationCredential, name?: string) => request<PasskeySummary>({ method: 'POST', url: '/auth/passkey/register', data: { challenge, credential, name } }),
  passkeyLogin: async (challenge: string, credential: components['schemas']['AssertionCredential']) => {
    const result = await request<SessionResponse>({ method: 'POST', url: '/auth/passkey/login', data: { challenge, credential } })
    applySessionToken(result)
    return result
  },

  // Media (API-SOC-24)
  uploadImage: (file: File, onProgress?: (percent: number) => void) => {
    const form = new FormData()
    form.append('file', file)
    return request<ImageInfo>({
      method: 'POST',
      url: '/images',
      data: form,
      onUploadProgress: makeProgressHandler(onProgress),
    })
  },

  // Questions (API-SOC-01..05)
  listQuestions: (params?: operations['listQuestions']['parameters']['query']) =>
    request<QuestionFeedResponse>({ method: 'GET', url: '/questions', params }),
  getQuestion: (questionId: string) =>
    request<QuestionDetail>({ method: 'GET', url: `/questions/${encodeURIComponent(questionId)}` }),
  createQuestion: (input: operations['createQuestion']['requestBody']['content']['application/json']) =>
    request<QuestionDetail>({ method: 'POST', url: '/questions', data: input }),
  editQuestion: (questionId: string, input: operations['editQuestion']['requestBody']['content']['application/json']) =>
    request<QuestionDetail>({ method: 'PUT', url: `/questions/${encodeURIComponent(questionId)}`, data: input }),
  deleteQuestion: (questionId: string) =>
    request<void>({ method: 'DELETE', url: `/questions/${encodeURIComponent(questionId)}` }),

  // Articles (API-SOC-06..10)
  listArticles: (params?: operations['listArticles']['parameters']['query']) =>
    request<ArticleFeedResponse>({ method: 'GET', url: '/articles', params }),
  getArticle: (articleId: string) =>
    request<ArticleDetail>({ method: 'GET', url: `/articles/${encodeURIComponent(articleId)}` }),
  createArticle: (input: operations['createArticle']['requestBody']['content']['application/json']) =>
    request<ArticleDetail>({ method: 'POST', url: '/articles', data: input }),
  editArticle: (articleId: string, input: operations['editArticle']['requestBody']['content']['application/json']) =>
    request<ArticleDetail>({ method: 'PUT', url: `/articles/${encodeURIComponent(articleId)}`, data: input }),
  deleteArticle: (articleId: string) =>
    request<void>({ method: 'DELETE', url: `/articles/${encodeURIComponent(articleId)}` }),

  // Tags & Revisions (API-SOC-11, 17, 23)
  listTags: (params?: operations['listTags']['parameters']['query']) =>
    request<TagListResponse>({ method: 'GET', url: '/tags', params }),
  getContentsByTag: (tagId: string, params?: operations['getContentsByTag']['parameters']['query']) =>
    request<TagContentsResponse>({ method: 'GET', url: `/tags/${encodeURIComponent(tagId)}/contents`, params }),
  listRevisions: (params: operations['listRevisions']['parameters']['query']) =>
    request<RevisionListResponse>({ method: 'GET', url: '/revisions', params }),

  // Comments & Replies (API-SOC-12..16, 25)
  listRootComments: (params: operations['listRootComments']['parameters']['query']) =>
    request<CommentListResponse>({ method: 'GET', url: '/comments', params }),
  createComment: (input: operations['createComment']['requestBody']['content']['application/json']) =>
    request<CommentDto>({ method: 'POST', url: '/comments', data: input }),
  editComment: (commentId: string, input: operations['editComment']['requestBody']['content']['application/json']) =>
    request<CommentDto>({ method: 'PUT', url: `/comments/${encodeURIComponent(commentId)}`, data: input }),
  deleteComment: (commentId: string) =>
    request<void>({ method: 'DELETE', url: `/comments/${encodeURIComponent(commentId)}` }),
  listCommentReplies: (commentId: string, params?: operations['listCommentReplies']['parameters']['query']) =>
    request<ReplyListResponse>({ method: 'GET', url: `/comments/${encodeURIComponent(commentId)}/replies`, params }),
  replyToComment: (commentId: string, input: operations['replyToComment']['requestBody']['content']['application/json']) =>
    request<ReplyDto>({ method: 'POST', url: `/comments/${encodeURIComponent(commentId)}/replies`, data: input }),

  // Votes & Bookmarks (API-SOC-18..20)
  voteArticle: (articleId: string, state: VoteState) =>
    request<VoteResult>({ method: 'PUT', url: `/articles/${encodeURIComponent(articleId)}/vote`, data: { state } }),
  voteComment: (commentId: string, state: VoteState) =>
    request<VoteResult>({ method: 'PUT', url: `/comments/${encodeURIComponent(commentId)}/vote`, data: { state } }),
  toggleBookmark: (input: operations['toggleBookmark']['requestBody']['content']['application/json']) =>
    request<BookmarkToggleResult>({ method: 'PUT', url: '/bookmarks', data: input }),

  // Global Search (API-SOC-22)
  globalSearch: (params: operations['globalSearch']['parameters']['query']) =>
    request<GlobalSearchResponse>({ method: 'GET', url: '/search', params }),

  // Doctor Verification (API-DV-01..05, API-DV-11)
  submitVerification: (input: VerificationSubmitInput, onProgress?: (percent: number) => void) =>
    request<SubmissionResult>({
      method: 'POST',
      url: '/verification-requests',
      data: buildVerificationFormData(input),
      onUploadProgress: makeProgressHandler(onProgress),
    }),
  resubmitVerification: (input: VerificationSubmitInput, onProgress?: (percent: number) => void) =>
    request<SubmissionResult>({
      method: 'POST',
      url: '/verification-requests/resubmissions',
      data: buildVerificationFormData(input),
      onUploadProgress: makeProgressHandler(onProgress),
    }),
  updateVerification: (input: VerificationSubmitInput, onProgress?: (percent: number) => void) =>
    request<SubmissionResult>({
      method: 'POST',
      url: '/verification-requests/updates',
      data: buildVerificationFormData(input),
      onUploadProgress: makeProgressHandler(onProgress),
    }),
  /** URL xem trước của ảnh chờ gắn cần Authorization: Bearer nên phải tải bằng axios, không dùng <img src>. */
  fetchPreviewBlob: (url: string) => request<Blob>({ method: 'GET', url, baseURL: '', responseType: 'blob' }),
  getVerificationStatus: () =>
    request<OwnVerificationStatus>({ method: 'GET', url: '/verification-requests/status' }),
  getVerificationHistory: (params?: operations['getVerificationHistory']['parameters']['query']) =>
    request<VerificationHistoryPage>({ method: 'GET', url: '/verification-requests/history', params }),
  getDoctorProfile: (userId: string) =>
    request<DoctorPublicProfile>({ method: 'GET', url: `/doctors/${encodeURIComponent(userId)}` }),

  // Notifications (API-NTF-01..04)
  listNotifications: (params?: NotificationListParams) =>
    request<NotificationListResponse>({ method: 'GET', url: '/notifications', params }),
  getUnreadNotificationCount: () =>
    request<UnreadNotificationCountResponse>({ method: 'GET', url: '/notifications/unread-count' }),
  markNotificationAsRead: (notificationId: string) =>
    request<MarkNotificationReadResponse>({ method: 'PATCH', url: `/notifications/${encodeURIComponent(notificationId)}/read` }),
  markAllNotificationsAsRead: () =>
    request<MarkAllNotificationsReadResponse>({ method: 'POST', url: '/notifications/read-all' }),

  // Reports (API-ADM-01)
  submitReport: (input: SubmitReportInput) =>
    request<ReportCreated>({ method: 'POST', url: '/reports', data: input }),
}

export function toBase64Url(value: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64Url(value: string) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
  const bytes = atob(padded)
  return Uint8Array.from(bytes, (char) => char.charCodeAt(0)).buffer
}
