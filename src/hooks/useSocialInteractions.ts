import { type InfiniteData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  apiClient,
  type ArticleDetail,
  type ArticleFeedResponse,
  type CommentListResponse,
  type QuestionDetail,
  type QuestionFeedResponse,
  type ReplyListResponse,
  type RevisionListResponse,
  type TagContentsResponse,
  type VoteResult,
  type VoteState,
} from '../api/client'
import { toast } from '../components/ui'
import { LIMITS } from '../lib/utils'

function voteNumeric(state: VoteState): number {
  if (state === 'UPVOTE') return 1
  if (state === 'DOWNVOTE') return -1
  return 0
}

/** Pure optimistic transition helper for UPVOTE / DOWNVOTE / NONE (BR-18). */
export function computeNextVote(
  currentVote: VoteState,
  currentScore: number,
  currentUp: number,
  currentDown: number,
  clicked: 'UPVOTE' | 'DOWNVOTE',
): { nextState: VoteState; score: number; upvoteCount: number; downvoteCount: number } {
  const nextState: VoteState = currentVote === clicked ? 'NONE' : clicked
  const delta = voteNumeric(nextState) - voteNumeric(currentVote)
  const upvoteDelta = (nextState === 'UPVOTE' ? 1 : 0) - (currentVote === 'UPVOTE' ? 1 : 0)
  const downvoteDelta = (nextState === 'DOWNVOTE' ? 1 : 0) - (currentVote === 'DOWNVOTE' ? 1 : 0)
  return {
    nextState,
    score: currentScore + delta,
    upvoteCount: Math.max(0, currentUp + upvoteDelta),
    downvoteCount: Math.max(0, currentDown + downvoteDelta),
  }
}

export function useVoteArticle(articleId: string) {
  const queryClient = useQueryClient()
  return useMutation<
    VoteResult,
    Error,
    {
      clicked: 'UPVOTE' | 'DOWNVOTE'
      currentVote: VoteState
      currentScore: number
      currentUp: number
      currentDown: number
    },
    {
      prevDetail: ArticleDetail | undefined
      prevLists: Array<[readonly unknown[], InfiniteData<ArticleFeedResponse> | undefined]>
    }
  >({
    mutationFn: ({ clicked, currentVote }) => {
      const nextState: VoteState = currentVote === clicked ? 'NONE' : clicked
      return apiClient.voteArticle(articleId, nextState)
    },
    onMutate: async ({ clicked, currentVote, currentScore, currentUp, currentDown }) => {
      await queryClient.cancelQueries({ queryKey: ['article', articleId] })
      await queryClient.cancelQueries({ queryKey: ['articles'] })
      const prevDetail = queryClient.getQueryData<ArticleDetail>(['article', articleId])
      const prevLists = queryClient.getQueriesData<InfiniteData<ArticleFeedResponse>>({ queryKey: ['articles'] })

      const optimistic = computeNextVote(currentVote, currentScore, currentUp, currentDown, clicked)
      if (prevDetail) {
        queryClient.setQueryData<ArticleDetail>(['article', articleId], {
          ...prevDetail,
          myVote: optimistic.nextState,
          score: optimistic.score,
          upvoteCount: optimistic.upvoteCount,
          downvoteCount: optimistic.downvoteCount,
        })
      }
      for (const [key, data] of prevLists) {
        if (!data) continue
        queryClient.setQueryData<InfiniteData<ArticleFeedResponse>>(key, {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.id === articleId
                ? {
                    ...item,
                    myVote: optimistic.nextState,
                    score: optimistic.score,
                    upvoteCount: optimistic.upvoteCount,
                    downvoteCount: optimistic.downvoteCount,
                  }
                : item,
            ),
          })),
        })
      }
      return { prevDetail, prevLists }
    },
    onError: (error, _vars, context) => {
      if (context?.prevDetail) {
        queryClient.setQueryData(['article', articleId], context.prevDetail)
      }
      if (context?.prevLists) {
        for (const [key, data] of context.prevLists) {
          queryClient.setQueryData(key, data)
        }
      }
      toast.error(error.message || 'Không thể bình chọn bài viết.')
    },
    onSuccess: (result) => {
      const current = queryClient.getQueryData<ArticleDetail>(['article', articleId])
      if (current) {
        queryClient.setQueryData<ArticleDetail>(['article', articleId], {
          ...current,
          myVote: result.myVote,
          score: result.score,
          upvoteCount: result.upvoteCount,
          downvoteCount: result.downvoteCount,
        })
      }
      const lists = queryClient.getQueriesData<InfiniteData<ArticleFeedResponse>>({ queryKey: ['articles'] })
      for (const [key, data] of lists) {
        if (!data) continue
        queryClient.setQueryData<InfiniteData<ArticleFeedResponse>>(key, {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.id === articleId
                ? {
                    ...item,
                    myVote: result.myVote,
                    score: result.score,
                    upvoteCount: result.upvoteCount,
                    downvoteCount: result.downvoteCount,
                  }
                : item,
            ),
          })),
        })
      }
      void queryClient.invalidateQueries({ queryKey: ['tag-contents'] })
    },
  })
}

export function useVoteComment() {
  const queryClient = useQueryClient()
  return useMutation<
    VoteResult,
    Error,
    {
      commentId: string
      clicked: 'UPVOTE' | 'DOWNVOTE'
      currentVote: VoteState
      currentScore: number
      currentUp: number
      currentDown: number
      rootType?: 'QUESTION' | 'ARTICLE'
      rootId?: string
    },
    {
      prevCommentPages: Array<[readonly unknown[], InfiniteData<CommentListResponse> | undefined]>
      prevReplyPages: Array<[readonly unknown[], InfiniteData<ReplyListResponse> | undefined]>
    }
  >({
    mutationFn: ({ commentId, clicked, currentVote }) => {
      const nextState: VoteState = currentVote === clicked ? 'NONE' : clicked
      return apiClient.voteComment(commentId, nextState)
    },
    onMutate: async ({ commentId, clicked, currentVote, currentScore, currentUp, currentDown, rootType, rootId }) => {
      const commentsKey = rootType && rootId ? ['comments', rootType, rootId] : ['comments']
      await queryClient.cancelQueries({ queryKey: commentsKey })
      await queryClient.cancelQueries({ queryKey: ['comment-replies'] })

      const prevCommentPages = queryClient.getQueriesData<InfiniteData<CommentListResponse>>({ queryKey: commentsKey })
      const prevReplyPages = queryClient.getQueriesData<InfiniteData<ReplyListResponse>>({ queryKey: ['comment-replies'] })
      const optimistic = computeNextVote(currentVote, currentScore, currentUp, currentDown, clicked)

      for (const [key, data] of prevCommentPages) {
        if (!data) continue
        queryClient.setQueryData<InfiniteData<CommentListResponse>>(key, {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((c) =>
              c.id === commentId
                ? {
                    ...c,
                    myVote: optimistic.nextState,
                    score: optimistic.score,
                    upvoteCount: optimistic.upvoteCount,
                    downvoteCount: optimistic.downvoteCount,
                  }
                : c,
            ),
          })),
        })
      }
      for (const [key, data] of prevReplyPages) {
        if (!data) continue
        queryClient.setQueryData<InfiniteData<ReplyListResponse>>(key, {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((r) =>
              r.id === commentId
                ? {
                    ...r,
                    myVote: optimistic.nextState,
                    score: optimistic.score,
                    upvoteCount: optimistic.upvoteCount,
                    downvoteCount: optimistic.downvoteCount,
                  }
                : r,
            ),
          })),
        })
      }
      return { prevCommentPages, prevReplyPages }
    },
    onError: (error, _vars, context) => {
      if (context?.prevCommentPages) {
        for (const [key, data] of context.prevCommentPages) {
          queryClient.setQueryData(key, data)
        }
      }
      if (context?.prevReplyPages) {
        for (const [key, data] of context.prevReplyPages) {
          queryClient.setQueryData(key, data)
        }
      }
      toast.error(error.message || 'Không thể bình chọn bình luận.')
    },
    onSuccess: (result, { commentId, rootType, rootId }) => {
      const commentsKey = rootType && rootId ? ['comments', rootType, rootId] : ['comments']
      const commentPages = queryClient.getQueriesData<InfiniteData<CommentListResponse>>({ queryKey: commentsKey })
      for (const [key, data] of commentPages) {
        if (!data) continue
        queryClient.setQueryData<InfiniteData<CommentListResponse>>(key, {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((c) =>
              c.id === commentId
                ? {
                    ...c,
                    myVote: result.myVote,
                    score: result.score,
                    upvoteCount: result.upvoteCount,
                    downvoteCount: result.downvoteCount,
                  }
                : c,
            ),
          })),
        })
      }
      const replyPages = queryClient.getQueriesData<InfiniteData<ReplyListResponse>>({ queryKey: ['comment-replies'] })
      for (const [key, data] of replyPages) {
        if (!data) continue
        queryClient.setQueryData<InfiniteData<ReplyListResponse>>(key, {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((r) =>
              r.id === commentId
                ? {
                    ...r,
                    myVote: result.myVote,
                    score: result.score,
                    upvoteCount: result.upvoteCount,
                    downvoteCount: result.downvoteCount,
                  }
                : r,
            ),
          })),
        })
      }
    },
  })
}

export function useToggleBookmark() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { targetType: 'QUESTION' | 'ARTICLE'; targetId: string; bookmarked: boolean }) =>
      apiClient.toggleBookmark(input),
    onMutate: async ({ targetType, targetId, bookmarked }) => {
      await queryClient.cancelQueries({ queryKey: ['questions'] })
      await queryClient.cancelQueries({ queryKey: ['articles'] })
      await queryClient.cancelQueries({ queryKey: ['tag-contents'] })
      await queryClient.cancelQueries({ queryKey: [targetType === 'QUESTION' ? 'question' : 'article', targetId] })

      const prevQuestion = queryClient.getQueryData<QuestionDetail>(['question', targetId])
      const prevArticle = queryClient.getQueryData<ArticleDetail>(['article', targetId])
      const prevQuestions = queryClient.getQueriesData<InfiniteData<QuestionFeedResponse>>({ queryKey: ['questions'] })
      const prevArticles = queryClient.getQueriesData<InfiniteData<ArticleFeedResponse>>({ queryKey: ['articles'] })
      const prevTagContents = queryClient.getQueriesData<InfiniteData<TagContentsResponse>>({ queryKey: ['tag-contents'] })

      if (targetType === 'QUESTION' && prevQuestion) {
        queryClient.setQueryData<QuestionDetail>(['question', targetId], { ...prevQuestion, bookmarked })
      }
      if (targetType === 'ARTICLE' && prevArticle) {
        queryClient.setQueryData<ArticleDetail>(['article', targetId], { ...prevArticle, bookmarked })
      }
      for (const [key, data] of prevQuestions) {
        if (!data || targetType !== 'QUESTION') continue
        queryClient.setQueryData<InfiniteData<QuestionFeedResponse>>(key, {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            items: p.items.map((it) => (it.id === targetId ? { ...it, bookmarked } : it)),
          })),
        })
      }
      for (const [key, data] of prevArticles) {
        if (!data || targetType !== 'ARTICLE') continue
        queryClient.setQueryData<InfiniteData<ArticleFeedResponse>>(key, {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            items: p.items.map((it) => (it.id === targetId ? { ...it, bookmarked } : it)),
          })),
        })
      }
      for (const [key, data] of prevTagContents) {
        if (!data) continue
        queryClient.setQueryData<InfiniteData<TagContentsResponse>>(key, {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            items: p.items.map((it) => (it.id === targetId ? { ...it, bookmarked } : it)),
          })),
        })
      }

      return { prevQuestion, prevArticle, prevQuestions, prevArticles, prevTagContents }
    },
    onError: (error, { targetId }, context) => {
      if (context?.prevQuestion) queryClient.setQueryData(['question', targetId], context.prevQuestion)
      if (context?.prevArticle) queryClient.setQueryData(['article', targetId], context.prevArticle)
      if (context?.prevQuestions) {
        for (const [k, d] of context.prevQuestions) queryClient.setQueryData(k, d)
      }
      if (context?.prevArticles) {
        for (const [k, d] of context.prevArticles) queryClient.setQueryData(k, d)
      }
      if (context?.prevTagContents) {
        for (const [k, d] of context.prevTagContents) queryClient.setQueryData(k, d)
      }
      toast.error(error.message || 'Không thể cập nhật trạng thái lưu.')
    },
    onSuccess: (result) => {
      toast.success(result.bookmarked ? 'Đã lưu vào bộ sưu tập' : 'Đã bỏ lưu')
      void queryClient.invalidateQueries({ queryKey: ['bookmarks'] })
    },
  })
}

export function useInfiniteRootComments(rootType: 'QUESTION' | 'ARTICLE', rootId: string, size = LIMITS.pageSize) {
  return useInfiniteQuery<CommentListResponse>({
    queryKey: ['comments', rootType, rootId, size],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiClient.listRootComments({
        rootType,
        rootId,
        cursor: typeof pageParam === 'string' ? pageParam : undefined,
        size,
      }),
    getNextPageParam: (lastPage) => (lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined),
    enabled: Boolean(rootId),
  })
}

export function useInfiniteCommentReplies(commentId: string, enabled: boolean, size = LIMITS.pageSize) {
  return useInfiniteQuery<ReplyListResponse>({
    queryKey: ['comment-replies', commentId, size],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiClient.listCommentReplies(commentId, {
        cursor: typeof pageParam === 'string' ? pageParam : undefined,
        size,
      }),
    getNextPageParam: (lastPage) => (lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined),
    enabled: Boolean(commentId) && enabled,
  })
}

function invalidateDiscussion(
  queryClient: ReturnType<typeof useQueryClient>,
  rootType: 'QUESTION' | 'ARTICLE',
  rootId: string,
  parentCommentId?: string | null,
) {
  void queryClient.invalidateQueries({ queryKey: ['comments', rootType, rootId] })
  if (parentCommentId) {
    void queryClient.invalidateQueries({ queryKey: ['comment-replies', parentCommentId] })
  }
  void queryClient.invalidateQueries({ queryKey: [rootType === 'QUESTION' ? 'question' : 'article', rootId] })
  void queryClient.invalidateQueries({ queryKey: [rootType === 'QUESTION' ? 'questions' : 'articles'] })
}

export function useCreateComment(rootType: 'QUESTION' | 'ARTICLE', rootId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { content: string; imageIds?: string[] }) =>
      apiClient.createComment({ rootType, rootId, content: input.content, imageIds: input.imageIds ?? [] }),
    onSuccess: () => invalidateDiscussion(queryClient, rootType, rootId),
  })
}

export function useReplyToComment(rootType: 'QUESTION' | 'ARTICLE', rootId: string, parentCommentId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { content: string; imageIds?: string[] }) =>
      apiClient.replyToComment(parentCommentId, { content: input.content, imageIds: input.imageIds ?? [] }),
    onSuccess: () => {
      invalidateDiscussion(queryClient, rootType, rootId, parentCommentId)
      void queryClient.invalidateQueries({ queryKey: ['comment-replies'] })
    },
  })
}

export function useUpdateComment(rootType: 'QUESTION' | 'ARTICLE', rootId: string, parentCommentId?: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ commentId, content, imageIds }: { commentId: string; content: string; imageIds?: string[] }) =>
      apiClient.editComment(commentId, { content, imageIds: imageIds ?? [] }),
    onSuccess: (_data, vars) => {
      invalidateDiscussion(queryClient, rootType, rootId, parentCommentId)
      void queryClient.invalidateQueries({ queryKey: ['comment-replies'] })
      void queryClient.invalidateQueries({ queryKey: ['revisions', 'COMMENT', vars.commentId] })
    },
  })
}

export function useDeleteComment(rootType: 'QUESTION' | 'ARTICLE', rootId: string, parentCommentId?: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (commentId: string) => apiClient.deleteComment(commentId),
    onSuccess: () => {
      invalidateDiscussion(queryClient, rootType, rootId, parentCommentId)
      void queryClient.invalidateQueries({ queryKey: ['comment-replies'] })
    },
  })
}

export function useRevisions(
  targetType: 'QUESTION' | 'ARTICLE' | 'COMMENT',
  targetId: string,
  page: number,
  enabled: boolean,
  size = LIMITS.pageSize,
) {
  return useQuery<RevisionListResponse>({
    queryKey: ['revisions', targetType, targetId, page, size],
    queryFn: () => apiClient.listRevisions({ targetType, targetId, page, size }),
    enabled: Boolean(targetId) && enabled,
  })
}
