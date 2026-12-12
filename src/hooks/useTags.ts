import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { apiClient, type TagContentsResponse, type TagListResponse } from '../api/client'
import { LIMITS } from '../lib/utils'

/** Deduplicate cursor-paginated items by stable id so infinite scroll never renders duplicates. */
export function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of items) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}

export function useTags(params?: { q?: string; page?: number; size?: number }, enabled = true) {
  const q = params?.q?.trim() || undefined
  const page = params?.page ?? 1
  const size = params?.size ?? LIMITS.pageSize
  return useQuery<TagListResponse>({
    queryKey: ['tags', { q, page, size }],
    queryFn: () => apiClient.listTags({ q, page, size }),
    staleTime: 60_000,
    enabled,
  })
}

export function useInfiniteTagContents(
  tagId: string,
  contentType: 'ALL' | 'QUESTION' | 'ARTICLE' = 'ALL',
  size: number = LIMITS.pageSize,
) {
  return useInfiniteQuery<TagContentsResponse>({
    queryKey: ['tag-contents', tagId, contentType, size],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiClient.getContentsByTag(tagId, {
        contentType,
        cursor: typeof pageParam === 'string' ? pageParam : undefined,
        size,
      }),
    getNextPageParam: (lastPage) => (lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined),
    enabled: Boolean(tagId),
  })
}
