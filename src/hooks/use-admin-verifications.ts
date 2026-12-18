import { useEffect, useState } from 'react'
import { certificateSource, verificationAdminApi, type ReviewInput, type VerificationFilters } from '../api/admin-verifications'
import type { LicenseFileDto } from '../api/client'
import { LIMITS } from '../lib/utils'
import { useAdminMutation, useAdminQuery } from './use-admin'

export function useVerificationQueue(filters: VerificationFilters) {
  const params = { page: 1, status: 'PENDING', size: LIMITS.pageSize, ...filters } satisfies VerificationFilters
  return useAdminQuery(['verifications', params], (signal) => verificationAdminApi.list(params, signal))
}

export function useVerificationDetail(id: string) {
  return useAdminQuery(['verification', id], (signal) => verificationAdminApi.detail(id, signal), !!id)
}

export function useApplicantHistory(accountId: string, page: number) {
  return useAdminQuery(['verification-history', accountId, page], (signal) => verificationAdminApi.history(accountId, page, signal))
}

export function useReviewDecision(id: string) {
  // A role change affects author badges on existing content as well as the doctor profile.
  return useAdminMutation((input: ReviewInput) => verificationAdminApi.review(id, input), [
    ['doctor-profile'], ['public-profile'], ['doctor-articles'], ['verification'], ['article'], ['articles'],
    ['question'], ['questions'], ['comments'], ['comment-replies'], ['global-search'], ['tag-contents'], ['bookmarks'],
  ])
}

// Retention periods can exceed the maximum duration of a single browser timer.
export function useExpired(deadline: string | null) {
  const [expired, setExpired] = useState(() => deadline !== null && !(Date.parse(deadline) > Date.now()))
  useEffect(() => {
    if (!deadline || expired) return
    const expires = Date.parse(deadline)
    let timer: number
    const schedule = () => {
      const remaining = expires - Date.now()
      if (remaining > 0) timer = window.setTimeout(schedule, Math.min(remaining, 2_147_483_647))
      else setExpired(true)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [deadline, expired])
  return expired
}

// The viewer is keyed by file and expiry. Keep temporary links and blobs out of query keys.
export function useCertificatePreview(file: LicenseFileDto) {
  const [src, setSrc] = useState<string>()
  const [failed, setFailed] = useState(false)
  const expired = useExpired(file.downloadUrlExpiresAt)
  useEffect(() => {
    if (expired) return
    const controller = new AbortController()
    const { signal } = controller
    let objectUrl: string | undefined
    const release = () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    certificateSource(file, signal).then((url) => {
      if (url.startsWith('blob:')) objectUrl = url
      if (signal.aborted) release()
      else { setSrc(url); setFailed(false) }
    }).catch(() => { if (!signal.aborted) setFailed(true) })
    return release
  }, [file, expired])
  return { src, failed: expired || failed, onError: () => setFailed(true) }
}
