import { apiRequest } from './client'
import type { operations } from './generated'

type BookmarkResponse = operations['listMyBookmarks']['responses'][200]['content']['application/json']
// allOf của schema phân trang sinh thêm Record<string, never>; giữ đúng các trường của operation.
export type BookmarkItem = Pick<BookmarkResponse['items'][number], 'targetType' | 'targetId' | 'contentAvailable' | 'title' | 'author' | 'bookmarkedAt'>
export type BookmarkPage = Omit<BookmarkResponse, 'items'> & { items: BookmarkItem[] }
export type BookmarkInput = operations['toggleBookmark']['requestBody']['content']['application/json']
export type BookmarkResult = operations['toggleBookmark']['responses'][200]['content']['application/json']

export const bookmarksApi = {
  list: (cursor: string | null = null, signal?: AbortSignal) => apiRequest<BookmarkPage>({
    method: 'GET',
    url: '/bookmarks',
    params: { size: 20, ...(cursor ? { cursor } : {}) },
    signal,
  }),
  set: (input: BookmarkInput) => apiRequest<BookmarkResult>({ method: 'PUT', url: '/bookmarks', data: input }),
}
