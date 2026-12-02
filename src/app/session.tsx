import { useEffect, type ReactNode } from 'react'
import { apiClient, HttpApiError, sessionRole, sessionToken } from '../lib/api-client'
import { hydrateRemoteUser } from '../mock/store'
import { useAuthStore } from '../store/auth'
import type { Role } from '../types'

export function applySession(profile: Awaited<ReturnType<typeof apiClient.getMe>>, role: Role) {
  useAuthStore.getState().setCurrentUser({ ...profile, role })
  hydrateRemoteUser(profile, role)
}

export function SessionBootstrap({ children }: { children: ReactNode }) {
  useEffect(() => {
    void (async () => {
      try {
        const token = await apiClient.refresh()
        if (!token) return
        const profile = await apiClient.getMe()
        // Vai trò được lấy từ phản hồi refresh; dùng trạng thái bác sĩ làm dự phòng.
        applySession(profile, sessionRole.get() ?? (profile.verifiedDoctor ? 'VERIFIED_DOCTOR' : 'NORMAL_USER'))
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
