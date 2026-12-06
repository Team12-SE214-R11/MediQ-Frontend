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
  suspensionDetected: boolean
  sessionVersion: number
  setAccessToken: (token: string | null, role?: AuthRole | null, preserveSessionVersion?: boolean) => void
  setCurrentUser: (user: AuthUser | null) => void
  finishInitialization: () => void
  clearSession: () => void
  markSuspended: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  currentRole: null,
  currentUser: null,
  isAuthenticated: false,
  isInitializing: true,
  suspensionDetected: false,
  sessionVersion: 0,
  setAccessToken: (accessToken, currentRole = null, preserveSessionVersion = false) => set((state) => ({ accessToken, currentRole, isAuthenticated: !!accessToken, sessionVersion: state.sessionVersion + (preserveSessionVersion ? 0 : 1), ...(accessToken ? { suspensionDetected: false } : {}) })),
  setCurrentUser: (currentUser) => set({ currentUser, isAuthenticated: !!currentUser }),
  finishInitialization: () => set({ isInitializing: false }),
  clearSession: () => set((state) => ({ accessToken: null, currentRole: null, currentUser: null, isAuthenticated: false, suspensionDetected: false, sessionVersion: state.sessionVersion + 1 })),
  markSuspended: () => set((state) => ({ accessToken: null, currentRole: null, currentUser: null, isAuthenticated: false, suspensionDetected: true, sessionVersion: state.sessionVersion + 1 })),
}))
