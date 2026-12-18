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
  /** Mã challenge 2FA (5 phút); chỉ giữ trong bộ nhớ, không ghi vào localStorage. */
  pendingTwoFactor: string | null
  setPendingTwoFactor: (challengeToken: string | null) => void
  setAccessToken: (token: string | null, role?: AuthRole | null, preserveSessionVersion?: boolean) => void
  setCurrentUser: (user: AuthUser | null) => void
  finishInitialization: () => void
  clearSession: () => void
  markSuspended: (suspendedUntil?: string | null) => void
}

export const useCurrentUser = () => useAuthStore((state) => state.currentUser)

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
  pendingTwoFactor: null,
  setPendingTwoFactor: (pendingTwoFactor) => set({ pendingTwoFactor }),
  setAccessToken: (accessToken, currentRole = null, preserveSessionVersion = false) => set((state) => ({ accessToken, currentRole, isAuthenticated: !!accessToken, sessionVersion: state.sessionVersion + (preserveSessionVersion ? 0 : 1), ...(accessToken ? { suspensionDetected: false, suspendedUntil: undefined } : {}) })),
  setCurrentUser: (currentUser) => set({ currentUser, isAuthenticated: !!currentUser }),
  finishInitialization: () => set({ isInitializing: false }),
  clearSession: () => set((state) => ({ accessToken: null, currentRole: null, currentUser: null, isAuthenticated: false, pendingTwoFactor: null, suspensionDetected: false, suspendedUntil: undefined, sessionVersion: state.sessionVersion + 1 })),
  markSuspended: (suspendedUntil) => set((state) => ({ accessToken: null, currentRole: null, currentUser: null, isAuthenticated: false, pendingTwoFactor: null, suspensionDetected: true, suspendedUntil, sessionVersion: state.sessionVersion + 1 })),
}))
