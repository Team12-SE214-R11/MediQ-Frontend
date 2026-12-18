import { useEffect, useRef, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { apiClient, HttpApiError, sessionRole, sessionToken } from '../lib/api-client'
import { useAuthStore } from '../store/auth'
import { applySession, loadProfile } from './session'

// Query phụ thuộc role của người xem: trạng thái xác minh và hồ sơ bác sĩ.
const ROLE_QUERY_KEYS = new Set(['verification', 'doctor-profile', 'public-profile', 'doctor-articles'])

export function SessionBootstrap({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.currentUser?.id)
  const previousUserId = useRef(userId)
  const tokenRole = useAuthStore((state) => state.currentRole)
  const profileRole = useAuthStore((state) => state.currentUser?.role)
  useEffect(() => {
    if (previousUserId.current && previousUserId.current !== userId) {
      // Xoá cache riêng tư khi đăng xuất/đổi tài khoản, kể cả request đang chờ.
      void queryClient.cancelQueries()
      queryClient.clear()
    }
    previousUserId.current = userId
  }, [queryClient, userId])
  useEffect(() => {
    // Refresh sau khi admin đổi role (duyệt/thu hồi bác sĩ) chỉ cập nhật token: đồng bộ lại profile và các query phụ thuộc role.
    if (!tokenRole || !profileRole || tokenRole === profileRole) return
    let active = true
    const sessionVersion = useAuthStore.getState().sessionVersion
    void loadProfile(tokenRole).then((profile) => {
      if (!active || useAuthStore.getState().sessionVersion !== sessionVersion) return
      applySession(profile, tokenRole)
      void queryClient.invalidateQueries({ predicate: ({ queryKey }) => ROLE_QUERY_KEYS.has(String(queryKey[0])) })
    }).catch(() => { /* giữ giao diện hiện tại; lần refresh hoặc tải lại trang sau sẽ đồng bộ */ })
    return () => { active = false }
  }, [queryClient, tokenRole, profileRole])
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
