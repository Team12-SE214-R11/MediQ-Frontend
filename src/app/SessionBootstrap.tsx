import { useEffect, type ReactNode } from 'react'
import { apiClient, HttpApiError, sessionRole, sessionToken } from '../lib/api-client'
import { useAuthStore } from '../store/auth'
import { applySession, loadProfile } from './session'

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
