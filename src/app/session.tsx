import { useEffect, type ReactNode } from 'react'
import { apiClient, sessionRole, sessionToken } from '../lib/api-client'
import { clearRemoteSession, hydrateRemoteUser } from '../mock/store'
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
        if (!token) {
          useAuthStore.getState().clearSession()
          clearRemoteSession()
          return
        }
        try {
          const profile = await apiClient.getMe()
          // Refresh responses carry the role; fetch it from the lightweight JWT-free
          // profile flag when available and default to the member role otherwise.
          applySession(profile, sessionRole.get() ?? (profile.verifiedDoctor ? 'VERIFIED_DOCTOR' : 'NORMAL_USER'))
        } catch {
          sessionToken.clear()
          clearRemoteSession()
        }
      } finally {
        useAuthStore.getState().finishInitialization()
      }
    })()
  }, [])
  return children
}
