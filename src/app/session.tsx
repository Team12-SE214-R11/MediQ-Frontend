import { useEffect, type ReactNode } from 'react'
import { apiClient, HttpApiError, sessionRole, sessionToken } from '../lib/api-client'
import { hydrateRemoteUser } from '../mock/store'
import { useAuthStore } from '../store/auth'
import type { Role } from '../types'

export function applySession(profile: Awaited<ReturnType<typeof apiClient.getMe>>, role: Role) {
  useAuthStore.getState().setCurrentUser({ ...profile, role })
  hydrateRemoteUser(profile, role)
}

/** `/users/me` is closed to ADMIN (REQ-USR-001); admins read `/admin/me` and get a profile with no member-only fields. */
export async function loadProfile(role: Role): Promise<Awaited<ReturnType<typeof apiClient.getMe>>> {
  if (role !== 'ADMIN') return apiClient.getMe()
  const admin = await apiClient.getAdminMe()
  return { ...admin, bio: null, status: 'ACTIVE', doctorProfileUrl: null, avatarUrl: null, verifiedDoctor: false }
}

export function SessionBootstrap({ children }: { children: ReactNode }) {
  useEffect(() => {
    void (async () => {
      try {
        const token = await apiClient.refresh()
        if (!token) return
        const role = sessionRole.get()
        const profile = await loadProfile(role ?? 'NORMAL_USER')
        // Vai trò được lấy từ phản hồi refresh; dùng trạng thái bác sĩ làm dự phòng.
        applySession(profile, role ?? (profile.verifiedDoctor ? 'VERIFIED_DOCTOR' : 'NORMAL_USER'))
      } catch (error) {
        // Lỗi mạng/5xx không chứng minh phiên đã hết hiệu lực.
        if (error instanceof HttpApiError && (error.status === 401 || error.status === 403)) {
          sessionToken.clear()
        }
      } finally {
        useAuthStore.getState().finishInitialization()
      }
    })()
  }, [])
  return children
}
