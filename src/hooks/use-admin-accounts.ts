import {
  type AdminAccount, createTag, deleteTag, getAccount, getAccountEmails, listAccounts, suspendAccount, unsuspendAccount,
} from '../api/admin-accounts'
import { LIMITS } from '../lib/utils'
import { useAdminMutation, useAdminQuery } from './use-admin'

export function useAdminAccount(id: string | null | undefined) {
  return useAdminQuery(['account', id], (signal) => getAccount(id!, signal), !!id)
}

export function useAdminAccounts(page: number) {
  return useAdminQuery(['accounts', page], (signal) => listAccounts(page, signal))
}

export function useAccountFilter(accounts: AdminAccount[], term: string, role: string, status: string, byEmail: boolean) {
  const matches = accounts.filter((a) => (!role || a.role === role) && (!status || a.status === status))
  const ids = matches.map((a) => a.id)
  const search = term.trim().toLowerCase()
  const lookup = byEmail && !!search && ids.length > 0
  const emails = useAdminQuery(['account-emails', ids], (signal) => getAccountEmails(ids, signal), lookup)
  const username = search.replace(/^@/, '')
  const rows = lookup
    ? matches.filter((a) => emails.data?.[a.id]?.toLowerCase().includes(search))
    : matches.filter((a) => a.username.toLowerCase().includes(username) || a.displayName.toLowerCase().includes(search))
  return { rows, emails: lookup ? emails : null }
}

export function validateSuspension(duration: string | null, reason: string) {
  const days = duration === null ? null : Number(duration)
  const daysError = days !== null && (!/^\d+$/.test(duration ?? '') || days < 1 || days > 365)
    ? 'Nhập số ngày nguyên từ 1 đến 365.' : undefined
  const reasonError = !reason.trim() ? 'Vui lòng nhập lý do tạm khoá.'
    : reason.length > LIMITS.reason ? 'Lý do không được vượt quá 1.000 ký tự.' : undefined
  return { daysError, reasonError, data: daysError || reasonError ? null : { days, reason: reason.trim() } }
}

export function useSuspendAccount() {
  return useAdminMutation(suspendAccount)
}

export function useUnsuspendAccount() {
  return useAdminMutation(unsuspendAccount)
}

const tagQueries = [['tags'], ['global-search'], ['tag-contents']]

export function useCreateTag() {
  return useAdminMutation(createTag, tagQueries)
}

export function useDeleteTag() {
  return useAdminMutation(deleteTag, tagQueries)
}
