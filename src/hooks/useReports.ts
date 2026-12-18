import { useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient, type SubmitReportInput } from '../api/client'
import { useAuthStore } from '../store/auth'

export function useSubmitReport() {
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.currentUser?.id ?? null)

  return useMutation({
    mutationFn: (input: SubmitReportInput) => apiClient.submitReport(input),
    onSuccess: () => {
      // POST /reports tạo thông báo REPORT_CREATED cho người báo cáo (FR-09).
      void queryClient.invalidateQueries({ queryKey: ['unread-notifications', userId] })
      void queryClient.invalidateQueries({ queryKey: ['notifications', userId] })
    },
  })
}
