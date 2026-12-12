import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiClient, type GlobalSearchParams, type GlobalSearchResponse } from '../api/client'
import { LIMITS } from '../lib/utils'

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}

export function useGlobalSearch(params: {
  q: string
  category?: GlobalSearchParams['category']
  page?: number
  size?: number
}) {
  const q = params.q.trim()
  const category = params.category ?? 'ALL'
  const page = params.page ?? 1
  const size = params.size ?? LIMITS.pageSize
  return useQuery<GlobalSearchResponse>({
    queryKey: ['global-search', { q, category, page, size }],
    queryFn: () => apiClient.globalSearch({ q, category, page, size }),
    enabled: q.length > 0,
    placeholderData: (prev) => prev,
  })
}
