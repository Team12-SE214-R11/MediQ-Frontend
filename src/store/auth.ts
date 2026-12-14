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
  suspendedUntil: string | null | undefined
  sessionVersion: number
  setAccessToken: (token: string | null, role?: AuthRole | null, preserveSessionVersion?: boolean) => void
  setCurrentUser: (user: AuthUser | null) => void
  finishInitialization: () => void
  clearSession: () => void
  markSuspended: (suspendedUntil?: string | null) => void
}

export function selectActiveUser(state: AuthState) {
  return state.isAuthenticated && !state.suspensionDetected && state.currentUser?.status === 'ACTIVE' ? state.currentUser : null
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  currentRole: null,
  currentUser: null,
  isAuthenticated: false,
  isInitializing: true,
  suspensionDetected: false,
  suspendedUntil: undefined,
  sessionVersion: 0,
  setAccessToken: (accessToken, currentRole = null, preserveSessionVersion = false) => set((state) => ({ accessToken, currentRole, isAuthenticated: !!accessToken, sessionVersion: state.sessionVersion + (preserveSessionVersion ? 0 : 1), ...(accessToken ? { suspensionDetected: false, suspendedUntil: undefined } : {}) })),
  setCurrentUser: (currentUser) => set({ currentUser, isAuthenticated: !!currentUser }),
  finishInitialization: () => set({ isInitializing: false }),
  clearSession: () => set((state) => ({ accessToken: null, currentRole: null, currentUser: null, isAuthenticated: false, suspensionDetected: false, suspendedUntil: undefined, sessionVersion: state.sessionVersion + 1 })),
  markSuspended: (suspendedUntil) => set((state) => ({ accessToken: null, currentRole: null, currentUser: null, isAuthenticated: false, suspensionDetected: true, suspendedUntil, sessionVersion: state.sessionVersion + 1 })),
}))
