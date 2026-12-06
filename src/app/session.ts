import { apiClient } from '../lib/api-client'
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
