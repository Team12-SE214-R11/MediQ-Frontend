import { useEffect, useRef, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { apiClient, HttpApiError, sessionRole, sessionToken } from '../lib/api-client'
import { useAuthStore } from '../store/auth'
import { applySession, loadProfile } from './session'

export function SessionBootstrap({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.currentUser?.id)
  const previousUserId = useRef(userId)
  useEffect(() => {
    if (previousUserId.current && previousUserId.current !== userId) {
      // Xoá cache riêng tư khi đăng xuất/đổi tài khoản, kể cả request đang chờ.
      void queryClient.cancelQueries()
      queryClient.clear()
    }
    previousUserId.current = userId
  }, [queryClient, userId])
  useEffect(() => {
    let active = true
    void (async () => {
      let sessionVersion = useAuthStore.getState().sessionVersion
      try {
        const token = await apiClient.refresh()
        if (!token) return
        sessionVersion = useAuthStore.getState().sessionVersion
        const role = sessionRole.get()
        const profile = await loadProfile(role ?? 'NORMAL_USER')
        if (!active || useAuthStore.getState().sessionVersion !== sessionVersion) return
        // Vai trò được lấy từ phản hồi refresh; dùng trạng thái bác sĩ làm dự phòng.
        applySession(profile, role ?? (profile.verifiedDoctor ? 'VERIFIED_DOCTOR' : 'NORMAL_USER'))
      } catch (error) {
        if (!active || useAuthStore.getState().sessionVersion !== sessionVersion) return
        // Lỗi mạng/5xx không chứng minh phiên đã hết hiệu lực.
        if (error instanceof HttpApiError && (error.status === 401 || error.status === 403) && !(error.status === 403 && error.code === 'ACCOUNT_SUSPENDED')) {
          sessionToken.clear()
        }
      } finally {
        if (active) useAuthStore.getState().finishInitialization()
      }
    })()
    return () => { active = false }
  }, [])
  return children
}
