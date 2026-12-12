import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  apiClient,
  type DoctorPublicProfile,
  type OwnVerificationStatus,
  type SubmissionResult,
  type VerificationHistoryPage,
  type VerificationSubmitInput,
} from '../api/client'
import { LIMITS } from '../lib/utils'

export function useVerificationStatus() {
  return useQuery<OwnVerificationStatus>({
    queryKey: ['verification', 'status'],
    queryFn: () => apiClient.getVerificationStatus(),
  })
}

export function useVerificationHistory(page = 1, size = LIMITS.pageSize) {
  return useQuery<VerificationHistoryPage>({
    queryKey: ['verification', 'history', page, size],
    queryFn: () => apiClient.getVerificationHistory({ page, size }),
  })
}

export function useOwnDoctorProfile(userId: string, enabled: boolean) {
  return useQuery<DoctorPublicProfile>({
    queryKey: ['doctor-profile', userId],
    queryFn: () => apiClient.getDoctorProfile(userId),
    enabled: Boolean(userId) && enabled,
    retry: false,
  })
}

export function useSubmitVerification() {
  const queryClient = useQueryClient()
  return useMutation<
    SubmissionResult,
    Error,
    {
      mode: 'NEW' | 'RESUBMISSION' | 'UPDATE'
      payload: VerificationSubmitInput
      onProgress?: (percent: number) => void
    }
  >({
    mutationFn: ({ mode, payload, onProgress }) => {
      if (mode === 'UPDATE') return apiClient.updateVerification(payload, onProgress)
      if (mode === 'RESUBMISSION') return apiClient.resubmitVerification(payload, onProgress)
      return apiClient.submitVerification(payload, onProgress)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['verification'] })
    },
  })
}
