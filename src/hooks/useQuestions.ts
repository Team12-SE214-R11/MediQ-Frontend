import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient, type QuestionDetail, type QuestionFeedResponse } from '../api/client'
import { LIMITS } from '../lib/utils'

export function useInfiniteQuestions(tagId?: string, size = LIMITS.pageSize) {
  const normalizedTag = tagId?.trim() || undefined
  return useInfiniteQuery<QuestionFeedResponse>({
    queryKey: ['questions', { tagId: normalizedTag, size }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiClient.listQuestions({
        tagId: normalizedTag,
        cursor: typeof pageParam === 'string' ? pageParam : undefined,
        size,
      }),
    getNextPageParam: (lastPage) => (lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined),
  })
}

export function useQuestionDetail(questionId?: string) {
  return useQuery<QuestionDetail>({
    queryKey: ['question', questionId],
    queryFn: () => apiClient.getQuestion(questionId!),
    enabled: Boolean(questionId),
    retry: (failureCount, error) => {
      const status = (error as { status?: number } | null)?.status
      if (status === 404 || status === 403 || status === 401) return false
      return failureCount < 1
    },
  })
}

export function useCreateQuestion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: apiClient.createQuestion,
    onSuccess: (created) => {
      queryClient.setQueryData(['question', created.id], created)
      void queryClient.invalidateQueries({ queryKey: ['questions'] })
      void queryClient.invalidateQueries({ queryKey: ['tags'] })
      void queryClient.invalidateQueries({ queryKey: ['tag-contents'] })
    },
  })
}

export function useUpdateQuestion(questionId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof apiClient.editQuestion>[1]) => apiClient.editQuestion(questionId, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(['question', questionId], updated)
      void queryClient.invalidateQueries({ queryKey: ['questions'] })
      void queryClient.invalidateQueries({ queryKey: ['tags'] })
      void queryClient.invalidateQueries({ queryKey: ['tag-contents'] })
      void queryClient.invalidateQueries({ queryKey: ['revisions', 'QUESTION', questionId] })
    },
  })
}

export function useDeleteQuestion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (questionId: string) => apiClient.deleteQuestion(questionId),
    onSuccess: (_data, questionId) => {
      queryClient.removeQueries({ queryKey: ['question', questionId] })
      void queryClient.invalidateQueries({ queryKey: ['questions'] })
      void queryClient.invalidateQueries({ queryKey: ['tags'] })
      void queryClient.invalidateQueries({ queryKey: ['tag-contents'] })
      void queryClient.invalidateQueries({ queryKey: ['bookmarks'] })
    },
  })
}
