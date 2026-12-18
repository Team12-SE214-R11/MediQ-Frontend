import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { doctorApi, type VisibilityRequest } from '../api/doctors'
import { HttpApiError } from '../api/client'
import { useAuthStore } from '../store/auth'

export const doctorKeys = {
  profile: (viewerId: string | undefined, userId: string | undefined) => ['doctor-profile', viewerId, userId] as const,
  user: (viewerId: string | undefined, userId: string | undefined) => ['public-profile', viewerId, userId] as const,
}

export function useDoctorProfile(userId: string | undefined) {
  const viewer = useAuthStore((state) => state.currentUser)
  const queryClient = useQueryClient()
  const enabled = !!viewer && !!userId
  const admin = viewer?.role === 'ADMIN'
  const retry = (count: number, error: Error) => !(error instanceof HttpApiError && error.status >= 400 && error.status < 500) && count < 1
  const profile = useQuery({
    queryKey: doctorKeys.profile(viewer?.id, userId),
    queryFn: ({ signal }) => doctorApi.getProfile(userId!, signal),
    enabled,
    retry,
    staleTime: 0,
  })
  // BR-03: ADMIN xem DTO bác sĩ; /users/{userId} chỉ dành cho thành viên.
  const user = useQuery({
    queryKey: doctorKeys.user(viewer?.id, userId),
    queryFn: ({ signal }) => doctorApi.getUser(userId!, signal),
    enabled: enabled && !admin,
    retry,
    staleTime: 0,
  })
  const visibility = useMutation({
    mutationKey: ['doctor-visibility', viewer?.id],
    mutationFn: (input: VisibilityRequest) => doctorApi.setVisibility(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: doctorKeys.profile(viewer?.id, userId) }),
        queryClient.invalidateQueries({ queryKey: doctorKeys.user(viewer?.id, userId) }),
      ])
    },
  })

  return { viewer, profile, user, visibility, loading: profile.isPending || (!admin && user.isPending) }
}

/** Hồ sơ công khai của một thành viên (API-USR-03); ADMIN bị server từ chối (BR-03). */
export function usePublicProfile(userId: string | undefined) {
  const viewer = useAuthStore((state) => state.currentUser)
  return useQuery({
    queryKey: doctorKeys.user(viewer?.id, userId),
    queryFn: ({ signal }) => doctorApi.getUser(userId!, signal),
    enabled: !!viewer && !!userId,
    retry: (count, error) => !(error instanceof HttpApiError && error.status >= 400 && error.status < 500) && count < 1,
  })
}

export function useDoctorArticles(userId: string | undefined, enabled: boolean) {
  const viewerId = useAuthStore((state) => state.currentUser?.id)
  return useInfiniteQuery({
    queryKey: ['doctor-articles', viewerId, userId],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => doctorApi.listArticles(userId!, pageParam, signal),
    getNextPageParam: (last) => (last.hasMore && last.nextCursor ? last.nextCursor : undefined),
    enabled: enabled && !!viewerId && !!userId,
  })
}
