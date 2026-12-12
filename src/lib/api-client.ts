import axios, { AxiosError, type AxiosRequestConfig, type AxiosResponse } from 'axios'
import type { components } from '../api/generated'
import { clearRemoteSession } from '../mock/store'
import { useAuthStore } from '../store/auth'

export type ApiErrorDetail = { field?: string; code: string; message: string }

export class HttpApiError extends Error {
  status: number
  code: string
  errors: ApiErrorDetail[]
  details: Record<string, unknown> | null

  constructor(status: number, message: string, code = 'REQUEST_FAILED', errors: ApiErrorDetail[] = [], details: Record<string, unknown> | null = null) {
    super(message)
    this.name = 'HttpApiError'
    this.status = status
    this.code = code
    this.errors = errors
    this.details = details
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
  return new HttpApiError(error.response?.status ?? 0, detail?.message ?? body?.message ?? error.message, error.response.status === 422 ? detail?.code ?? body?.code : body?.code ?? detail?.code, body?.errors ?? [], body?.details ?? null)
}

http.interceptors.request.use((config) => {
  const { accessToken, sessionVersion } = useAuthStore.getState()
  const sessionConfig = config as SessionRequestConfig
  sessionConfig._sessionVersion = sessionVersion
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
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
}

export function toBase64Url(value: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64Url(value: string) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
  const bytes = atob(padded)
  return Uint8Array.from(bytes, (char) => char.charCodeAt(0)).buffer
}
