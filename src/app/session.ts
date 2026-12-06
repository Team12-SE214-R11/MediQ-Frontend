import { apiClient } from '../lib/api-client'
import { hydrateRemoteUser } from '../mock/store'
import { useAuthStore } from '../store/auth'
import type { Role } from '../types'

export function applySession(profile: Awaited<ReturnType<typeof apiClient.getMe>>, role: Role) {
  useAuthStore.getState().setCurrentUser({ ...profile, role })
  hydrateRemoteUser(profile, role)
}
