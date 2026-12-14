import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { getAuditLogs, getDashboard } from '../api/admin'
import { HttpApiError } from '../api/client'
import { LIMITS } from '../lib/utils'
import { selectActiveUser, useAuthStore } from '../store/auth'

function adminId(state: ReturnType<typeof useAuthStore.getState>) {
  const user = selectActiveUser(state)
  return user?.role === 'ADMIN' ? user.id : null
}

function useAdminSession() {
  const id = useAuthStore(adminId)
  const version = useAuthStore((state) => state.sessionVersion)
  function checkSession() {
    const current = useAuthStore.getState()
    if (!id || adminId(current) !== id || current.sessionVersion !== version) {
      throw new Error('Phiên quản trị đã thay đổi. Vui lòng đăng nhập lại.')
    }
  }
  return { id, checkSession }
}

export function useAdminQuery<T>(key: QueryKey, load: (signal: AbortSignal) => Promise<T>, enabled = true) {
  const { id, checkSession } = useAdminSession()
  return useQuery({
    queryKey: ['admin', id, ...key],
    queryFn: ({ signal }) => {
      checkSession()
      return load(signal)
    },
    enabled: !!id && enabled,
    gcTime: 0,
    retry: false,
  })
}

export function useDashboard() {
  return useAdminQuery(['dashboard'], getDashboard)
}

export function useAuditLogs() {
  const { id, checkSession } = useAdminSession()
  return useInfiniteQuery({
    queryKey: ['admin', id, 'audit-logs'],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => {
      checkSession()
      return getAuditLogs({ page: pageParam, size: LIMITS.pageSize }, signal)
    },
    getNextPageParam: (last) => last.page < last.totalPages ? last.page + 1 : undefined,
    enabled: !!id,
    gcTime: 0,
    retry: false,
  })
}

export function useAdminMutation<I, T>(action: (input: I) => Promise<T>, related: readonly QueryKey[] = []) {
  const { id, checkSession } = useAdminSession()
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: I) => {
      checkSession()
      const result = await action(input)
      checkSession()
      return result
    },
    retry: false,
    gcTime: 0,
    onSettled: async (_, error) => {
      // Một quản trị viên khác có thể đã xử lý hoặc gỡ đối tượng trước đó.
      if (error && !(error instanceof HttpApiError && [404, 409].includes(error.status))) return
      await Promise.all([['admin', id], ...related].map((queryKey) => client.invalidateQueries({ queryKey })))
    },
  })
}
