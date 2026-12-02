import { create } from 'zustand'
import type { PublicProfile } from '../lib/api-client'
import type { Role } from '../types'

export type AuthUser = PublicProfile & { role: Role }
export type AuthRole = Role

interface AuthState {
  accessToken: string | null
  currentRole: AuthRole | null
  currentUser: AuthUser | null
  isAuthenticated: boolean
  isInitializing: boolean
  setAccessToken: (token: string | null, role?: AuthRole | null) => void
  setCurrentUser: (user: AuthUser | null) => void
  finishInitialization: () => void
  clearSession: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  currentRole: null,
  currentUser: null,
  isAuthenticated: false,
  isInitializing: true,
  setAccessToken: (accessToken, currentRole = null) => set({ accessToken, currentRole, isAuthenticated: !!accessToken }),
  setCurrentUser: (currentUser) => set({ currentUser, isAuthenticated: !!currentUser }),
  finishInitialization: () => set({ isInitializing: false }),
  clearSession: () => set({ accessToken: null, currentRole: null, currentUser: null, isAuthenticated: false }),
}))
