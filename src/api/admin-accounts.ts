import { HttpApiError, apiRequest } from './client'
import type { components } from './generated'
import { LIMITS } from '../lib/utils'

type Schemas = components['schemas']
export type AdminAccount = Schemas['AdminAccountSummary']
type AccountPage = Omit<Schemas['AccountPage'], 'items'> & { items: AdminAccount[] }

export function listAccounts(page: number, signal: AbortSignal) {
  return apiRequest<AccountPage>({ method: 'GET', url: '/admin/accounts', params: { page, size: LIMITS.pageSize }, signal })
}

export function getAccount(id: string, signal: AbortSignal) {
  return apiRequest<Schemas['AdminAccountDetail']>({ method: 'GET', url: `/admin/accounts/${id}`, signal })
}

// Email is available only in account detail. Limit an explicit lookup to the current page.
export async function getAccountEmails(ids: string[], signal: AbortSignal) {
  const emails: Record<string, string> = {}
  for (let offset = 0; offset < ids.length; offset += 4) {
    signal.throwIfAborted()
    await Promise.all(ids.slice(offset, offset + 4).map(async (id) => {
      try {
        const detail = await getAccount(id, signal)
        emails[id] = detail.email
      } catch (error) {
        // An account may have been deleted since the list was fetched.
        if (!(error instanceof HttpApiError && error.status === 404)) throw error
      }
    }))
  }
  return emails
}

export function suspendAccount({ id, data }: { id: string; data: Schemas['SuspendAccountRequest'] }) {
  return apiRequest<Schemas['SuspendedAccountResponse']>({ method: 'POST', url: `/admin/accounts/${id}/suspend`, data })
}

export function unsuspendAccount(id: string) {
  return apiRequest<Schemas['UnsuspendedAccountResponse']>({ method: 'POST', url: `/admin/accounts/${id}/unsuspend` })
}

export function createTag(data: Schemas['CreateTagRequest']) {
  return apiRequest<Schemas['TagSummary']>({ method: 'POST', url: '/admin/tags', data })
}

export function deleteTag(id: string) {
  return apiRequest<void>({ method: 'DELETE', url: `/admin/tags/${id}` })
}
