import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient, type ArticleDetail, type ArticleFeedResponse } from '../api/client'
import { LIMITS } from '../lib/utils'

export function useInfiniteArticles(tagId?: string, size = LIMITS.pageSize) {
  const normalizedTag = tagId?.trim() || undefined
  return useInfiniteQuery<ArticleFeedResponse>({
    queryKey: ['articles', { tagId: normalizedTag, size }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiClient.listArticles({
        tagId: normalizedTag,
        cursor: typeof pageParam === 'string' ? pageParam : undefined,
        size,
      }),
    getNextPageParam: (lastPage) => (lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined),
  })
}

export function useArticleDetail(articleId?: string) {
  return useQuery<ArticleDetail>({
    queryKey: ['article', articleId],
    queryFn: () => apiClient.getArticle(articleId!),
    enabled: Boolean(articleId),
    retry: (failureCount, error) => {
      const status = (error as { status?: number } | null)?.status
      if (status === 404 || status === 403 || status === 401) return false
      return failureCount < 1
    },
  })
}

export function useCreateArticle() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: apiClient.createArticle,
    onSuccess: (created) => {
      queryClient.setQueryData(['article', created.id], created)
      void queryClient.invalidateQueries({ queryKey: ['articles'] })
      void queryClient.invalidateQueries({ queryKey: ['tags'] })
      void queryClient.invalidateQueries({ queryKey: ['tag-contents'] })
    },
  })
}

export function useUpdateArticle(articleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof apiClient.editArticle>[1]) => apiClient.editArticle(articleId, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(['article', articleId], updated)
      void queryClient.invalidateQueries({ queryKey: ['articles'] })
      void queryClient.invalidateQueries({ queryKey: ['tags'] })
      void queryClient.invalidateQueries({ queryKey: ['tag-contents'] })
      void queryClient.invalidateQueries({ queryKey: ['revisions', 'ARTICLE', articleId] })
    },
  })
}

export function useDeleteArticle() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (articleId: string) => apiClient.deleteArticle(articleId),
    onSuccess: (_data, articleId) => {
      queryClient.removeQueries({ queryKey: ['article', articleId] })
      void queryClient.invalidateQueries({ queryKey: ['articles'] })
      void queryClient.invalidateQueries({ queryKey: ['tags'] })
      void queryClient.invalidateQueries({ queryKey: ['tag-contents'] })
      void queryClient.invalidateQueries({ queryKey: ['bookmarks'] })
    },
  })
}
